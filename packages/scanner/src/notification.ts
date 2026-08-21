import type { NormalizedRecord, RunMode } from "@kyltornet/core";

export type NotificationDecisionInput = {
  mode: RunMode;
  suppressNotifications?: boolean;
  isNewRecord: boolean;
  contentChanged: boolean;
  hasConfiguredKeywordMatch?: boolean;
  record: Pick<NormalizedRecord, "confidence" | "registeredDate">;
};

/**
 * Decide whether a discovered record belongs in the notification batch.
 *
 * Identity is determined by the source/external-id lookup, not by the
 * diary's registered date. This means a newly published record with an old
 * registered date is still notified, while content changes to an existing
 * record remain silent in the MVP.
 */
export function shouldNotifyRecord(input: NotificationDecisionInput): boolean {
  if (input.mode === "baseline" || input.suppressNotifications) return false;
  if (!input.isNewRecord) return false;
  if (input.contentChanged) return false;
  return input.record.confidence === "high" || input.hasConfiguredKeywordMatch === true;
}
