export type ThemeInput = { id: string; need: string };
export type Theme = { name: string; description: string; ids: string[] };

function asString(v: unknown, max = 160): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function normalizeTheme(raw: unknown): Theme | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const name = asString(o.name, 60);
  if (!name) return null;
  const description = asString(o.description, 160);
  const ids = Array.isArray(o.ids) ? o.ids.filter((x): x is string => typeof x === "string") : [];
  return { name, description, ids };
}

// Validates model-suggested themes against the known input ids.
export function validateThemes(raw: unknown, inputIds: string[]): Theme[] {
  const known = new Set(inputIds);
  const seen = new Set<string>();
  const themes: Theme[] = [];

  const arr = Array.isArray(raw) ? raw : [];
  for (const item of arr) {
    const t = normalizeTheme(item);
    if (!t) continue;
    const ids = t.ids.filter((id) => known.has(id) && !seen.has(id));
    ids.forEach((id) => seen.add(id));
    themes.push({ ...t, ids });
    if (themes.length >= 6) break;
  }

  // Drop empty themes except we may need an "Other" bucket.
  const nonEmpty: Theme[] = themes.filter((t) => t.ids.length > 0);
  const missing = inputIds.filter((id) => !seen.has(id));
  if (missing.length > 0) {
    const other = nonEmpty.find((t) => t.name.toLowerCase() === "other");
    if (other) {
      other.ids.push(...missing);
    } else if (nonEmpty.length < 6) {
      nonEmpty.push({ name: "Other", description: "Needs that did not fit another theme.", ids: missing });
    } else {
      // No room for a new bucket; append to the last theme to keep every id placed.
      nonEmpty[nonEmpty.length - 1].ids.push(...missing);
    }
  }

  return nonEmpty.filter((t) => t.ids.length > 0).slice(0, 6);
}
