/** Convert an ISO-like timestamp to the calendar date expected by PostgreSQL. */
export function databaseDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = value.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match?.[1] ?? null;
}
