import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { formatDate, inferCategoryIds, MONITORED_MUNICIPALITIES, subtractDays, type NormalizedRecord, type RunMode, type SearchKeywordInput } from "@kyltornet/core";
import {
  appSettings,
  ensureDatabaseReady,
  notificationBatches,
  notificationItems,
  recordCategories,
  recordDocuments,
  recordKeywords,
  recordLocations,
  records,
  recordVersions,
  runRequests,
  scanItems,
  scanRuns,
  scannerLeases,
  searchKeywords,
  sources,
  watches
} from "@kyltornet/db";
import {
  collectCiceronRecords,
  collectEskilstunaRecords,
  collectHuddingeRecords,
  collectNorrkopingRecords,
  collectSodertaljeRecords,
  collectSolnaRecords,
  collectStockholmRecords,
  collectVarmdoRecords,
  collectVasterasRecords
} from "@kyltornet/sources";
import { Resend } from "resend";
import { contentHash } from "./hash";
import { shouldNotifyRecord } from "./notification";
import { databaseDate } from "./persistence";
import { extractAddress, geocodeRecord } from "./geocode";

export type ScannerResult = {
  batchKey: string;
  mode: "scheduled" | "manual";
  scannedSources: number;
  discoveredRecords: number;
  newRecords: number;
  failures: Array<{ sourceId: string; message: string }>;
  notificationWarning: string | null;
};

function windowFor(
  watch: typeof watches.$inferSelect,
  baselineStart: string,
  manual: boolean,
  now: Date,
  keywordBackfillRequired = false
) {
  const to = formatDate(now);
  const isBaseline = !watch.baselineCompletedAt;
  const from = isBaseline || keywordBackfillRequired
    ? baselineStart
    : formatDate(subtractDays(now, Number(process.env.WORKER_LOOKBACK_DAYS ?? 14)));
  const mode: RunMode = isBaseline ? "baseline" : manual ? "manual" : "scheduled";
  return { from, to, mode, isBaseline, isKeywordBackfill: keywordBackfillRequired && !isBaseline };
}

async function collect(source: typeof sources.$inferSelect, input: { from: string; to: string; runId: string; keywords: SearchKeywordInput[] }): Promise<NormalizedRecord[]> {
  if (source.id === "stockholm-webbdiarium") {
    return collectStockholmRecords(
      source.baseUrl ?? "https://etjanster.stockholm.se/MiljoforvaltningensDiarium",
      input
    );
  }
  if (source.id === "manual-huddinge") return collectHuddingeRecords(source.baseUrl ?? "https://externtdiarium.huddinge.se", input);
  if (source.id === "manual-solna") return collectSolnaRecords(source.baseUrl ?? "https://lexapi.solna.se/Lex2PublishWasm", input);
  if (source.id === "manual-varmdo") return collectVarmdoRecords(source.baseUrl ?? "https://varmdo.pj.360online.com", input);
  if (source.id === "manual-sodertalje") return collectSodertaljeRecords(source.baseUrl ?? "https://diariet.sodertalje.se", input);
  if (source.id === "manual-eskilstuna") return collectEskilstunaRecords(source.baseUrl ?? "https://www.eskilstuna.se/kommun-och-politik/ta-del-av-beslut/diarium/sok-i-kommunens-diarium", input);
  if (source.id === "manual-norrkoping") return collectNorrkopingRecords(source.baseUrl ?? "https://diariet.norrkoping.se", input);
  if (source.id === "manual-vasteras") return collectVasterasRecords(source.baseUrl ?? "https://e-diariet.vasteras.se", input);
  if (source.id === "manual-boras") return collectCiceronRecords(source.baseUrl ?? "https://diarier.boras.se", "boras", input);
  if (source.id === "manual-halmstad") return collectCiceronRecords(source.baseUrl ?? "https://diarium.halmstad.se", "halmstad", input);
  throw new Error(`Ingen adapter är implementerad för källan ${source.id}`);
}

async function backfillMissingLocations(
  db: Awaited<ReturnType<typeof ensureDatabaseReady>>,
  sourceId: string
) {
  const missing = await db.select({ record: records }).from(records)
    .leftJoin(recordLocations, eq(recordLocations.recordId, records.id))
    .where(and(
      eq(records.sourceId, sourceId),
      or(
        isNull(recordLocations.recordId),
        inArray(recordLocations.geocodeStatus, ["pending", "failed", "not_found", "no_address"])
      )
    ));
  for (const { record } of missing) {
    const municipality = MONITORED_MUNICIPALITIES.find((item) => item.id === record.municipalityId);
    const municipalityName = municipality?.name ?? record.municipalityId;
    const location = await geocodeRecord({ title: record.title, rawMetadata: record.rawMetadata }, municipalityName, fetch, municipality?.county);
    const now = new Date();
    await db.insert(recordLocations).values({ recordId: record.id, ...location, geocodedAt: now, updatedAt: now }).onConflictDoUpdate({
      target: recordLocations.recordId,
      set: { ...location, geocodedAt: now, updatedAt: now }
    });
  }
}

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
}

function recordUrl(recordId: string): string | null {
  const configured = process.env.APP_BASE_URL
    ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : null);
  if (!configured) return null;
  try {
    const url = new URL(`/records/${recordId}`, configured);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

async function sendNotification(
  db: Awaited<ReturnType<typeof ensureDatabaseReady>>,
  batchKey: string,
  newRecords: Array<typeof records.$inferSelect>,
  recipient: string
): Promise<string | null> {
  if (!newRecords.length) return null;
  const idempotencyKey = `new-records/${batchKey}/${recipient}`;
  const existing = await db.select().from(notificationBatches).where(and(
    eq(notificationBatches.batchKey, batchKey),
    eq(notificationBatches.recipient, recipient)
  ));
  const batch = existing[0] ?? (await db.insert(notificationBatches).values({ batchKey, recipient, idempotencyKey }).returning())[0];
  if (!batch) return "Notifieringsbatchen kunde inte skapas";
  for (const record of newRecords) {
    await db.insert(notificationItems).values({ batchId: batch.id, recordId: record.id }).onConflictDoNothing();
  }
  if (batch.status === "sent") return null;
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.ALERT_FROM_EMAIL;
  if (!apiKey || !from) {
    const message = "Nya träffar sparades, men RESEND_API_KEY eller ALERT_FROM_EMAIL saknas";
    await db.update(notificationBatches).set({ status: "failed", errorMessage: message }).where(eq(notificationBatches.id, batch.id));
    return message;
  }
  try {
    const lines = newRecords.map((record) => {
      const detailsUrl = recordUrl(record.id);
      const title = detailsUrl
        ? `<a href="${escapeHtml(detailsUrl)}"><strong>${escapeHtml(record.title)}</strong></a>`
        : `<strong>${escapeHtml(record.title)}</strong>`;
      const municipality = MONITORED_MUNICIPALITIES.find((item) => item.id === record.municipalityId)?.name ?? record.municipalityId;
      return `<li>${title}<br/>${escapeHtml(municipality)} · ${escapeHtml(record.diaryNumber ?? "Diarienummer saknas")} · ${escapeHtml(record.registeredDate ?? "Datum saknas")}</li>`;
    }).join("");
    const result = await new Resend(apiKey).emails.send({
      from,
      to: [recipient],
      subject: `Nya diarieträffar (${newRecords.length})`,
      html: `<p>En körning hittade nya träffar på dina konfigurerade sökord.</p><ul>${lines}</ul>`
    }, { idempotencyKey });
    if (result.error) throw new Error(result.error.message);
    await db.update(notificationBatches).set({ status: "sent", providerId: result.data?.id ?? null, errorMessage: null, sentAt: new Date() }).where(eq(notificationBatches.id, batch.id));
    return null;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Okänt notifieringsfel";
    await db.update(notificationBatches).set({ status: "failed", errorMessage: message }).where(eq(notificationBatches.id, batch.id));
    return `Träffarna sparades men mejlet kunde inte skickas: ${message}`;
  }
}

async function claimPendingRequests(db: Awaited<ReturnType<typeof ensureDatabaseReady>>) {
  const pending = await db.select().from(runRequests).where(eq(runRequests.status, "pending"));
  const claimed: Array<typeof runRequests.$inferSelect> = [];
  for (const request of pending) {
    const row = (await db.update(runRequests)
      .set({ status: "running" })
      .where(and(eq(runRequests.id, request.id), eq(runRequests.status, "pending")))
      .returning())[0];
    if (row) claimed.push(row);
  }
  return claimed;
}

function leaseDurationMs(): number {
  const configuredMinutes = Number(process.env.SCANNER_LEASE_MINUTES ?? 20);
  const minutes = Number.isFinite(configuredMinutes) && configuredMinutes > 0 ? configuredMinutes : 20;
  return minutes * 60_000;
}

async function acquireLease(
  db: Awaited<ReturnType<typeof ensureDatabaseReady>>,
  sourceId: string,
  ownerId: string,
  now: Date
): Promise<boolean> {
  const lockedUntil = new Date(now.valueOf() + leaseDurationMs());
  const acquired = await db.insert(scannerLeases).values({ sourceId, ownerId, lockedUntil }).onConflictDoUpdate({
    target: scannerLeases.sourceId,
    set: { ownerId, lockedUntil },
    setWhere: sql`${scannerLeases.lockedUntil} <= now()`
  }).returning({ sourceId: scannerLeases.sourceId });
  return acquired.length > 0;
}

async function releaseLease(
  db: Awaited<ReturnType<typeof ensureDatabaseReady>>,
  sourceId: string,
  ownerId: string
): Promise<void> {
  await db.delete(scannerLeases).where(and(eq(scannerLeases.sourceId, sourceId), eq(scannerLeases.ownerId, ownerId)));
}

export async function runScanner(): Promise<ScannerResult> {
  const db = await ensureDatabaseReady();
  const now = new Date();
  const settings = (await db.select().from(appSettings).where(eq(appSettings.id, 1)))[0] ?? {
    baselineStart: "2024-02-01",
    alertEmail: null,
    defaultIntervalDays: 7
  };
  const activeKeywordRows = await db.select().from(searchKeywords).where(eq(searchKeywords.enabled, true));
  const keywordInputs: SearchKeywordInput[] = activeKeywordRows.map(({ id, keyword, normalizedKeyword }) => ({
    id,
    keyword,
    queries: normalizedKeyword === "kyltorn" ? ["kyltorn", "kyl-torn", "kyl torn"] : [keyword]
  }));
  if (!keywordInputs.length) throw new Error("Minst ett aktivt sökord krävs för att köra bevakningen");
  const customKeywordIds = new Set(activeKeywordRows.filter(({ normalizedKeyword }) => normalizedKeyword !== "kyltorn").map(({ id }) => id));
  const claimedRequests = await claimPendingRequests(db);
  const manual = claimedRequests.length > 0;
  const runAllRequested = claimedRequests.some((request) => request.sourceId === null);
  const requestedSourceIds = new Set(claimedRequests.flatMap((request) => request.sourceId ? [request.sourceId] : []));
  const candidates = await db
    .select({ source: sources, watch: watches })
    .from(watches)
    .innerJoin(sources, eq(sources.id, watches.sourceId))
    .where(and(eq(watches.enabled, true), eq(sources.enabled, true)));
  const due = candidates.filter(({ source, watch }) =>
    runAllRequested || requestedSourceIds.has(source.id) || (!manual && (watch.nextRunAt === null || watch.nextRunAt <= now))
  );
  const batchKey = manual
    ? `manual-${formatDate(now)}-${claimedRequests[0]?.id ?? now.getTime()}`
    : `scheduled-${formatDate(now)}`;
  const newRecords: Array<typeof records.$inferSelect> = [];
  const failures: ScannerResult["failures"] = [];
  let discoveredRecords = 0;
  let scannedSources = 0;
  const ownerId = randomUUID();
  const blockedSourceIds = new Set<string>();

  for (const candidate of due) {
    if (!(await acquireLease(db, candidate.source.id, ownerId, now))) {
      blockedSourceIds.add(candidate.source.id);
      continue;
    }
    const keywordBackfillRequired = customKeywordIds.size > 0 && (
      !candidate.watch.keywordBackfillCompletedAt
      || activeKeywordRows.some(({ id, normalizedKeyword, updatedAt }) =>
        normalizedKeyword !== "kyltorn"
        && customKeywordIds.has(id)
        && updatedAt > candidate.watch.keywordBackfillCompletedAt!
      )
    );
    const window = windowFor(candidate.watch, settings.baselineStart, manual, now, keywordBackfillRequired);
    let scanRunId: string | undefined;
    try {
      const run = (await db.insert(scanRuns).values({
        batchKey,
        sourceId: candidate.source.id,
        mode: window.mode,
        fromDate: window.from,
        toDate: window.to
      }).onConflictDoNothing({ target: [scanRuns.batchKey, scanRuns.sourceId] }).returning())[0];
      if (!run) continue;
      scanRunId = run.id;
      scannedSources += 1;
      const discovered = await collect(candidate.source, { from: window.from, to: window.to, runId: run.id, keywords: keywordInputs });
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
        let stored = (await db.select().from(records).where(and(
          eq(records.sourceId, candidate.source.id),
          eq(records.externalId, normalized.externalId)
        )))[0];
        let isNewRecord = false;
        let contentChanged = false;
        if (!stored) {
          const inserted = (await db.insert(records).values({
            sourceId: candidate.source.id,
            externalId: normalized.externalId,
            municipalityId: normalized.municipalityId,
            diaryNumber: normalized.diaryNumber,
            title: normalized.title,
            status: normalized.status,
            registeredDate: databaseDate(normalized.registeredDate),
            classificationCode: normalized.classificationCode,
            sourceUrl: normalized.sourceUrl,
            confidence: normalized.confidence,
            contentHash: hash,
            rawMetadata: normalized.rawMetadata
          }).onConflictDoNothing({ target: [records.sourceId, records.externalId] }).returning())[0];
          if (inserted) {
            stored = inserted;
            isNewRecord = true;
          } else {
            stored = (await db.select().from(records).where(and(
              eq(records.sourceId, candidate.source.id),
              eq(records.externalId, normalized.externalId)
            )))[0];
          }
        } else {
          contentChanged = stored.contentHash !== hash;
          if (contentChanged) {
            await db.insert(recordVersions).values({
              recordId: stored.id,
              contentHash: hash,
              snapshot: normalized as unknown as Record<string, unknown>
            });
          }
          const updated = (await db.update(records).set({
            diaryNumber: normalized.diaryNumber,
            title: normalized.title,
            status: normalized.status,
            registeredDate: databaseDate(normalized.registeredDate),
            classificationCode: normalized.classificationCode,
            sourceUrl: normalized.sourceUrl,
            confidence: normalized.confidence,
            contentHash: hash,
            rawMetadata: normalized.rawMetadata,
            lastSeenAt: now,
            updatedAt: now
          }).where(eq(records.id, stored.id)).returning())[0];
          if (updated) stored = updated;
        }
        if (stored && shouldNotifyRecord({
          mode: window.mode,
          suppressNotifications: window.isKeywordBackfill,
          isNewRecord,
          contentChanged,
          record: normalized,
          hasConfiguredKeywordMatch: (normalized.matchedKeywordIds ?? []).some((keywordId) => customKeywordIds.has(keywordId))
        })) found.push(stored);
        if (stored) {
          const matchedKeywordIds = [...new Set(normalized.matchedKeywordIds ?? [])];
          if (matchedKeywordIds.length) {
            const validIds = new Set(activeKeywordRows.map(({ id }) => id));
            const assignments = matchedKeywordIds.filter((keywordId) => validIds.has(keywordId)).map((keywordId) => ({ recordId: stored!.id, keywordId }));
            if (assignments.length) await db.insert(recordKeywords).values(assignments).onConflictDoNothing();
          }
          const categoryIds = inferCategoryIds(normalized.title);
          if (normalized.documents?.length && !categoryIds.includes("handling")) categoryIds.push("handling");
          await db.insert(recordCategories).values(categoryIds.map((categoryId) => ({ recordId: stored!.id, categoryId }))).onConflictDoNothing();
          for (const document of normalized.documents ?? []) {
            await db.insert(recordDocuments).values({
              recordId: stored.id,
              externalId: document.externalId,
              type: document.type,
              subtitle: document.subtitle,
              status: document.status,
              statusDate: databaseDate(document.statusDate),
              requestUrl: document.requestUrl,
              lastSeenAt: now
            }).onConflictDoUpdate({
              target: [recordDocuments.recordId, recordDocuments.externalId],
              set: {
                type: document.type,
                subtitle: document.subtitle,
                status: document.status,
                statusDate: databaseDate(document.statusDate),
                requestUrl: document.requestUrl,
                lastSeenAt: now
              }
            });
          }
          const existingLocation = (await db.select().from(recordLocations).where(eq(recordLocations.recordId, stored.id)).limit(1))[0];
          const extractedAddress = extractAddress(normalized);
          const addressChanged = Boolean(extractedAddress && extractedAddress !== existingLocation?.address);
          if (!existingLocation || addressChanged || ["pending", "failed", "not_found"].includes(existingLocation.geocodeStatus)) {
            const municipality = MONITORED_MUNICIPALITIES.find((item) => item.id === normalized.municipalityId);
            const municipalityName = municipality?.name ?? normalized.municipalityId;
            const location = await geocodeRecord(normalized, municipalityName, fetch, municipality?.county);
            await db.insert(recordLocations).values({
              recordId: stored.id,
              ...location,
              geocodedAt: new Date(),
              updatedAt: new Date()
            }).onConflictDoUpdate({
              target: recordLocations.recordId,
              set: { ...location, geocodedAt: new Date(), updatedAt: new Date() }
            });
          }
        }
      }
      discoveredRecords += staged.length;
      newRecords.push(...found);
      await backfillMissingLocations(db, candidate.source.id);
      await db.update(scanRuns).set({
        status: "succeeded",
        discoveredCount: staged.length,
        newCount: found.length,
        finishedAt: new Date()
      }).where(eq(scanRuns.id, run.id));
      await db.update(watches).set({
        baselineCompletedAt: window.isBaseline ? now : candidate.watch.baselineCompletedAt,
        keywordBackfillCompletedAt: now,
        nextRunAt: new Date(now.valueOf() + candidate.watch.intervalDays * 86_400_000),
        consecutiveFailures: 0,
        lastSuccessAt: now,
        lastError: null,
        updatedAt: now
      }).where(eq(watches.id, candidate.watch.id));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Okänt fel";
      failures.push({ sourceId: candidate.source.id, message });
      if (scanRunId) {
        await db.update(scanRuns).set({ status: "failed", errorMessage: message, finishedAt: new Date() }).where(eq(scanRuns.id, scanRunId));
      }
      await db.update(watches).set({
        consecutiveFailures: candidate.watch.consecutiveFailures + 1,
        lastError: message,
        updatedAt: now
      }).where(eq(watches.id, candidate.watch.id));
    } finally {
      try {
        await releaseLease(db, candidate.source.id, ownerId);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Okänt lease-fel";
        failures.push({ sourceId: candidate.source.id, message: `Kunde inte frigöra scanner-lås: ${message}` });
      }
    }
  }

  const notificationWarning = settings.alertEmail
    ? await sendNotification(db, batchKey, newRecords, settings.alertEmail)
    : null;
  for (const request of claimedRequests) {
    const requestBlocked = request.sourceId === null
      ? blockedSourceIds.size > 0
      : blockedSourceIds.has(request.sourceId);
    await db.update(runRequests).set({
      status: requestBlocked ? "pending" : failures.length ? "failed" : "succeeded"
    }).where(eq(runRequests.id, request.id));
  }
  return {
    batchKey,
    mode: manual ? "manual" : "scheduled",
    scannedSources,
    discoveredRecords,
    newRecords: newRecords.length,
    failures,
    notificationWarning
  };
}

export { contentHash } from "./hash";
export { shouldNotifyRecord } from "./notification";
