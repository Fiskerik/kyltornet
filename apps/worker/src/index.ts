import { and, eq, inArray } from "drizzle-orm";
import { formatDate, subtractDays, type NormalizedRecord } from "@kyltornet/core";
import { createDb, appSettings, records, recordVersions, runRequests, scanItems, scanRuns, sources, watches, notificationBatches, notificationItems } from "@kyltornet/db";
import { collectStockholmRecords } from "@kyltornet/sources";
import { Resend } from "resend";
import { contentHash } from "./hash";

const now = new Date();

function windowFor(watch: typeof watches.$inferSelect, baselineStart: string) {
  const to = formatDate(now);
  const from = watch.baselineCompletedAt ? formatDate(subtractDays(now, Number(process.env.WORKER_LOOKBACK_DAYS ?? 14))) : baselineStart;
  return { from, to, mode: watch.baselineCompletedAt ? "scheduled" : "baseline" as "scheduled" | "baseline" };
}

async function collect(source: typeof sources.$inferSelect, input: { from: string; to: string; runId: string }): Promise<NormalizedRecord[]> {
  if (source.id === "stockholm-webbdiarium") return collectStockholmRecords(source.baseUrl ?? "https://etjanster.stockholm.se/MiljoforvaltningensDiarium", input);
  throw new Error(`Ingen adapter är implementerad för källan ${source.id}`);
}

async function sendNotification(db: ReturnType<typeof createDb>, batchKey: string, newRecords: Array<typeof records.$inferSelect>, recipient: string) {
  if (!newRecords.length) return;
  const idempotencyKey = `new-records/${batchKey}/${recipient}`;
  const existing = await db.select().from(notificationBatches).where(and(eq(notificationBatches.batchKey, batchKey), eq(notificationBatches.recipient, recipient)));
  const batch = existing[0] ?? (await db.insert(notificationBatches).values({ batchKey, recipient, idempotencyKey }).returning())[0];
  if (!batch) throw new Error("Kunde inte skapa notifieringsbatch");
  for (const record of newRecords) await db.insert(notificationItems).values({ batchId: batch.id, recordId: record.id }).onConflictDoNothing();
  if (batch.status === "sent") return;
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.ALERT_FROM_EMAIL;
  if (!apiKey || !from) throw new Error("RESEND_API_KEY eller ALERT_FROM_EMAIL saknas");
  const resend = new Resend(apiKey);
  const lines = newRecords.map((record) => `<li><strong>${escapeHtml(record.title)}</strong><br/>${escapeHtml(record.municipalityId)} · ${escapeHtml(record.diaryNumber ?? "Diarienummer saknas")} · ${escapeHtml(record.registeredDate ?? "Datum saknas")}</li>`).join("");
  const result = await resend.emails.send({ from, to: [recipient], subject: `Nya kyltornsposter (${newRecords.length})`, html: `<p>En körning hittade nya synliga kyltornsposter.</p><ul>${lines}</ul>` }, { idempotencyKey });
  await db.update(notificationBatches).set({ status: "sent", providerId: result.data?.id ?? null, sentAt: new Date() }).where(eq(notificationBatches.id, batch.id));
}

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
}

export async function runWorker() {
  const db = createDb();
  const settings = (await db.select().from(appSettings).where(eq(appSettings.id, 1)))[0] ?? { baselineStart: "2024-02-01", alertEmail: null, defaultIntervalDays: 7 };
  const pendingRequests = await db.select().from(runRequests).where(eq(runRequests.status, "pending"));
  const requestIds = pendingRequests.map((request) => request.id);
  if (requestIds.length) await db.update(runRequests).set({ status: "running" }).where(inArray(runRequests.id, requestIds));
  const runAllRequested = pendingRequests.some((request) => request.sourceId === null);
  const requestedSourceIds = new Set(pendingRequests.flatMap((request) => request.sourceId ? [request.sourceId] : []));
  const candidates = await db
    .select({ source: sources, watch: watches })
    .from(watches)
    .innerJoin(sources, eq(sources.id, watches.sourceId))
    .where(and(eq(watches.enabled, true), eq(sources.enabled, true)));
  const due = candidates.filter(({ source, watch }) =>
    runAllRequested || requestedSourceIds.has(source.id) || watch.nextRunAt === null || watch.nextRunAt <= now
  );
  const newRecords: Array<typeof records.$inferSelect> = [];
  let failedCount = 0;
  const batchKey = pendingRequests.length ? `manual-${formatDate(now)}-${pendingRequests[0]?.id ?? "run"}` : `scheduled-${formatDate(now)}`;
  for (const candidate of due) {
    const window = windowFor(candidate.watch, settings.baselineStart);
    const run = (await db.insert(scanRuns).values({ batchKey, sourceId: candidate.source.id, mode: window.mode, fromDate: window.from, toDate: window.to }).onConflictDoNothing({ target: [scanRuns.batchKey, scanRuns.sourceId] }).returning())[0];
    if (!run) continue;
    try {
      const discovered = await collect(candidate.source, { ...window, runId: run.id });
      const isBaseline = !candidate.watch.baselineCompletedAt;
      if (discovered.length) {
        await db.insert(scanItems).values(discovered.map((normalized) => ({
          runId: run.id,
          externalId: normalized.externalId,
          contentHash: contentHash(normalized),
          snapshot: normalized as unknown as Record<string, unknown>
        }))).onConflictDoNothing();
      }
      const staged = await db.select().from(scanItems).where(eq(scanItems.runId, run.id));
      const found: Array<typeof records.$inferSelect> = [];
      for (const stagedItem of staged) {
        const normalized = stagedItem.snapshot as unknown as NormalizedRecord;
        const hash = stagedItem.contentHash;
        const existing = (await db.select().from(records).where(and(eq(records.sourceId, candidate.source.id), eq(records.externalId, normalized.externalId))))[0];
        if (!existing) {
          const inserted = (await db.insert(records).values({ sourceId: candidate.source.id, externalId: normalized.externalId, municipalityId: normalized.municipalityId, diaryNumber: normalized.diaryNumber, title: normalized.title, status: normalized.status, registeredDate: normalized.registeredDate, classificationCode: normalized.classificationCode, sourceUrl: normalized.sourceUrl, confidence: normalized.confidence, contentHash: hash, rawMetadata: normalized.rawMetadata }).returning())[0];
          if (inserted && !isBaseline && normalized.confidence === "high") found.push(inserted);
        } else {
          await db.update(records).set({ diaryNumber: normalized.diaryNumber, title: normalized.title, status: normalized.status, registeredDate: normalized.registeredDate, classificationCode: normalized.classificationCode, sourceUrl: normalized.sourceUrl, confidence: normalized.confidence, contentHash: hash, rawMetadata: normalized.rawMetadata, lastSeenAt: now, updatedAt: now }).where(eq(records.id, existing.id));
          if (existing.contentHash !== hash) await db.insert(recordVersions).values({ recordId: existing.id, contentHash: hash, snapshot: normalized as unknown as Record<string, unknown> });
        }
      }
      newRecords.push(...found);
      await db.update(scanRuns).set({ status: "succeeded", discoveredCount: staged.length, newCount: found.length, finishedAt: new Date() }).where(eq(scanRuns.id, run.id));
      await db.update(watches).set({ baselineCompletedAt: isBaseline ? now : candidate.watch.baselineCompletedAt, nextRunAt: new Date(now.valueOf() + candidate.watch.intervalDays * 86_400_000), consecutiveFailures: 0, lastSuccessAt: now, lastError: null, updatedAt: now }).where(eq(watches.id, candidate.watch.id));
    } catch (error) {
      failedCount += 1;
      const message = error instanceof Error ? error.message : "Okänt fel";
      await db.update(scanRuns).set({ status: "failed", errorMessage: message, finishedAt: new Date() }).where(eq(scanRuns.id, run.id));
      await db.update(watches).set({ consecutiveFailures: candidate.watch.consecutiveFailures + 1, lastError: message, updatedAt: now }).where(eq(watches.id, candidate.watch.id));
    }
  }
  let notificationError: unknown;
  try {
    if (settings.alertEmail) await sendNotification(db, batchKey, newRecords, settings.alertEmail);
  } catch (error) {
    notificationError = error;
  }
  if (requestIds.length) await db.update(runRequests).set({ status: failedCount || notificationError ? "failed" : "succeeded" }).where(inArray(runRequests.id, requestIds));
  if (notificationError) throw notificationError;
}

if (process.env.NODE_ENV !== "test") {
  runWorker().catch((error) => {
    console.error(JSON.stringify({ event: "worker_failed", message: error instanceof Error ? error.message : String(error) }));
    process.exitCode = 1;
  });
}
