import { createHash } from "node:crypto";
import type { NormalizedRecord } from "@kyltornet/core";

export function contentHash(record: NormalizedRecord): string {
  const stable = JSON.stringify({
    externalId: record.externalId,
    diaryNumber: record.diaryNumber,
    title: record.title,
    status: record.status,
    registeredDate: record.registeredDate,
    classificationCode: record.classificationCode,
    confidence: record.confidence
  });
  return createHash("sha256").update(stable).digest("hex");
}
