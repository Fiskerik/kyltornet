export function formatDate(value: string | Date | null | undefined, includeTime = false) {
  if (!value) return "Saknas";
  const date = value instanceof Date ? value : new Date(value.length === 10 ? `${value}T12:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("sv-SE", includeTime ? { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Stockholm" } : { dateStyle: "medium", timeZone: "Europe/Stockholm" }).format(date);
}

export function confidenceLabel(value: string) {
  if (value === "high") return "Tydlig träff";
  if (value === "review") return "Behöver granskas";
  return "Ej relevant";
}

export type CaseStatusKind = "ongoing" | "closed" | "unknown";

export function caseStatusKind(value: string | null | undefined): CaseStatusKind {
  const normalized = value?.toLocaleLowerCase("sv-SE") ?? "";
  if (/avslut|stäng|slutför|closed/.test(normalized)) return "closed";
  if (/pågå|beredning|öppen|handlägg|inledd|open/.test(normalized)) return "ongoing";
  return "unknown";
}

export function caseStatusRank(value: string | null | undefined) {
  const kind = caseStatusKind(value);
  return kind === "ongoing" ? 0 : kind === "unknown" ? 1 : 2;
}

export function caseStatusLabel(value: string | null | undefined) {
  return value?.trim() || "Status okänd";
}

const registratorEmails: Record<string, string> = {
  boras: "boras.stad@boras.se",
  gavle: "gavle.kommun@gavle.se",
  halmstad: "direkt@halmstad.se",
  stockholm: "miljoforvaltningen@stockholm.se",
  huddinge: "mbf@huddinge.se",
  lulea: "Lulea.kommun@lulea.se",
  solna: "miljohalsoskyddsnamnden@solna.se",
  umea: "umea.kommun@umea.se",
  varmdo: "varmdo.kommun@varmdo.se"
};

export function buildRequestEmail(input: { municipalityId: string; diaryNumber: string | null; title: string; documentLabel?: string | null }) {
  const email = registratorEmails[input.municipalityId];
  if (!email) return null;
  const reference = input.diaryNumber ?? "diarienummer saknas";
  const subject = `Begäran om allmän handling – ${reference}`;
  const documentLine = input.documentLabel ? `\nJag önskar ta del av handlingen: ${input.documentLabel}.` : "\nJag önskar ta del av handlingarna i ärendet.";
  const body = `Hej,\n\nJag begär att få ta del av allmänna handlingar i följande ärende:\nDiarienummer: ${reference}\nÄrende: ${input.title}${documentLine}\n\nSkicka gärna handlingarna digitalt. Meddela mig innan ni tar ut eventuell avgift.\n\nVänliga hälsningar`;
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function safeExternalUrl(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export type ExternalLink = { href: string; label: string };

const linkKeyPattern = /(url|uri|href|link|document|handling|beslut|bilaga)/i;

export function collectExternalLinks(metadata: Record<string, unknown>, sourceUrl?: string | null) {
  const links = new Map<string, ExternalLink>();
  const add = (value: unknown, label: string) => {
    const href = safeExternalUrl(value);
    if (href && !links.has(href)) links.set(href, { href, label });
  };

  if (sourceUrl) add(sourceUrl, "Öppna kommunens webbdiarium");

  const walk = (value: unknown, key: string, depth: number) => {
    if (depth > 4 || value === null || value === undefined) return;
    if (typeof value === "string") {
      if (linkKeyPattern.test(key) || safeExternalUrl(value)) add(value, humanizeMetadataKey(key));
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item, index) => walk(item, `${key} ${index + 1}`, depth + 1));
      return;
    }
    if (typeof value === "object") {
      const object = value as Record<string, unknown>;
      const label = [object.title, object.name, object.label].find((item) => typeof item === "string") as string | undefined;
      const directUrl = [object.url, object.href, object.uri, object.link].find((item) => safeExternalUrl(item));
      if (directUrl) add(directUrl, label || humanizeMetadataKey(key));
      Object.entries(object).forEach(([childKey, childValue]) => walk(childValue, childKey, depth + 1));
    }
  };

  Object.entries(metadata).forEach(([key, value]) => walk(value, key, 0));
  return [...links.values()];
}

export function humanizeMetadataKey(key: string) {
  const known: Record<string, string> = {
    errandId: "Ärende-id",
    registerPlanLabel: "Klassificering",
    registerPlanDesignation: "Klassificeringsbeteckning",
    runId: "Körnings-id",
    documentUrl: "Dokument",
    decisionUrl: "Beslut",
    documents: "Dokument"
  };
  if (known[key]) return known[key];
  return key.replace(/([a-zåäö])([A-ZÅÄÖ])/g, "$1 $2").replace(/[_-]+/g, " ").replace(/^./, (letter) => letter.toUpperCase());
}

export function displayMetadata(metadata: Record<string, unknown>) {
  return Object.entries(metadata)
    .filter(([, value]) => value !== null && value !== undefined && ["string", "number", "boolean"].includes(typeof value) && !safeExternalUrl(value))
    .map(([key, value]) => ({ key, label: humanizeMetadataKey(key), value: typeof value === "boolean" ? (value ? "Ja" : "Nej") : String(value) }));
}
