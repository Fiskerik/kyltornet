import type { Confidence } from "./types";

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("sv-SE")
    .replace(/[–—-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export function classifyTitle(title: string, classificationCode?: string | null): Confidence {
  const value = normalize(title);
  const mentionsCoolingTower = /kyl\s*torn/.test(value);
  if (mentionsCoolingTower && /anmalan/.test(value)) return "high";
  if (mentionsCoolingTower) return "review";
  if (classificationCode === "6.8.2" && /anmalan/.test(value)) return "review";
  if (/legionella/.test(value)) return "review";
  return "irrelevant";
}

export function normalizeSearchText(value: string): string {
  return normalize(value);
}
