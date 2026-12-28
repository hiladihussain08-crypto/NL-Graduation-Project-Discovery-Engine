import { FIELD_KEYS } from "./codebook.ts";
import type { FieldKey } from "./codebook.ts";

export type Tags = Record<FieldKey, string>;

export type Notes = {
  what_was_said: string;
  unmet_need: string;
};

export type Item = {
  id: string;
  source: string;
  text: string;
  gold?: Partial<Record<FieldKey, string>>;
};

export type Tagged = Item & {
  tags: Tags; // what the AI said
  overrides?: Partial<Tags>; // what the human corrected
  correctionNote?: string;
  notes: Notes;
  reason: string;
  quote: string;
  confidence: "low" | "medium" | "high";
  fixed?: FieldKey[]; // fields where the model returned a value outside the codebook
  error?: string;
};

export function effective(t: Tagged): Tags {
  return { ...t.tags, ...(t.overrides ?? {}) };
}

// Items worth a human glance before trusting the findings.
export function needsALook(t: Tagged): boolean {
  return (
    t.confidence === "low" ||
    (t.fixed?.length ?? 0) > 0 ||
    effective(t).stuck_step === "unclear" ||
    Object.keys(t.overrides ?? {}).length > 0
  );
}

export function countBy(items: Tagged[], key: FieldKey): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of items) {
    if (t.error) continue;
    const v = effective(t)[key];
    out[v] = (out[v] ?? 0) + 1;
  }
  return out;
}

export function crosstab(items: Tagged[], rowKey: FieldKey, colKey: FieldKey): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  for (const t of items) {
    if (t.error) continue;
    const e = effective(t);
    const r = e[rowKey];
    const c = e[colKey];
    out[r] ??= {};
    out[r][c] = (out[r][c] ?? 0) + 1;
  }
  return out;
}

export type Agreement = {
  field: FieldKey;
  compared: number;
  matches: number;
  pct: number;
  mismatches: { id: string; gold: string; ai: string }[];
};

// Compares the AI's ORIGINAL labels (not human corrections) with the hand-labelled golden set.
export function agreement(items: Tagged[], fields: FieldKey[] = FIELD_KEYS): Agreement[] {
  return fields
    .map((field) => {
      let compared = 0;
      let matches = 0;
      const mismatches: Agreement["mismatches"] = [];
      for (const t of items) {
        if (t.error) continue;
        const gold = t.gold?.[field];
        if (!gold) continue;
        compared++;
        if (gold === t.tags[field]) matches++;
        else mismatches.push({ id: t.id, gold, ai: t.tags[field] });
      }
      return { field, compared, matches, pct: compared ? (matches / compared) * 100 : 0, mismatches };
    })
    .filter((a) => a.compared > 0);
}

export type Opportunity = {
  step: string;
  count: number;
  share: number; // % of items that were NOT settled smoothly
  influence: number; // 1-5, user's judgement
  score: number;
};

// Opportunity score = how often the step blocks settlement x how much the product could influence it.
// "influence" is a human judgement (1-5), which is why it is editable in the dashboard.
export function rankOpportunities(items: Tagged[], influence: Record<string, number>): Opportunity[] {
  const counts = countBy(items, "stuck_step");
  const blocked = Object.entries(counts).filter(([k]) => k !== "settled_smoothly");
  const total = blocked.reduce((s, [, n]) => s + n, 0);
  if (!total) return [];
  return blocked
    .filter(([k]) => k !== "unclear")
    .map(([step, count]) => {
      const share = (count / total) * 100;
      const w = influence[step] ?? 3;
      return { step, count, share, influence: w, score: share * w };
    })
    .sort((a, b) => b.score - a.score);
}
