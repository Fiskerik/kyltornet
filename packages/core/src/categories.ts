export const DEFAULT_CATEGORIES = [
  { id: "kyltorn", name: "Kyltorn", slug: "kyltorn", isSystem: true },
  { id: "handling", name: "Handling", slug: "handling", isSystem: true },
  { id: "anmalan", name: "Anmälan", slug: "anmalan", isSystem: true },
  { id: "sanktionsavgift", name: "Sanktionsavgift", slug: "sanktionsavgift", isSystem: true }
] as const;

export function inferCategoryIds(title: string): string[] {
  const normalized = title.toLocaleLowerCase("sv-SE");
  const ids = ["kyltorn"];
  if (/anmäl/.test(normalized)) ids.push("anmalan");
  if (/sanktionsavgift/.test(normalized)) ids.push("sanktionsavgift");
  if (/handling|skrivelse|rapport|beslut/.test(normalized)) ids.push("handling");
  return ids;
}
