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
    confidence: record.confidence,
    documents: [...(record.documents ?? [])]
      .sort((left, right) => left.externalId.localeCompare(right.externalId))
      .map(({ externalId, type, subtitle, status, statusDate }) => ({ externalId, type, subtitle, status, statusDate }))
  });
  return createHash("sha256").update(stable).digest("hex");
}
