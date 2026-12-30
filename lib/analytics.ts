// Shared definitions for the analytics dashboard in the app and the offline HTML.
// Keep everything here plain and free of browser APIs so both can use it.
import { FIELDS, labelFor } from "./codebook.ts";
import type { FieldKey } from "./codebook.ts";

export const DASH_COLORS = {
  positive: "#1e8e3e",
  neutral: "#f9ab00",
  complaint: "#d93025",
  bar: "#1a73e8",
  grey: "#80868b",
} as const;

export const UNCLEAR_VALUE = "unclear";
export const HIDE_UNCLEAR_LABEL = "Hide can't-tell posts";

export function clearCount<T>(list: T[], field: FieldKey, get: (item: T) => string): number {
  return list.filter((item) => get(item) !== UNCLEAR_VALUE).length;
}

export function clearLabelLine(clear: number, total: number): string {
  return `${clear} of ${total} posts have a clear label`;
}

export const CHART_FIELDS: { field: FieldKey; title: string; kind: "donut" | "bars" }[] = [
  { field: "sentiment_type", title: "Mood", kind: "donut" },
  { field: "stuck_step", title: "Where it got stuck", kind: "bars" },
  { field: "settle_method", title: "How they settled", kind: "bars" },
  { field: "group_type", title: "Group type", kind: "bars" },
];

export const EXPLORER_FILTERS: { id: string; field: FieldKey; label: string }[] = [
  { id: "post-type", field: "sentiment_type", label: "Mood" },
  { id: "group-type", field: "group_type", label: "Group type" },
  { id: "stuck", field: "stuck_step", label: "Where it got stuck" },
  { id: "group-size", field: "group_size", label: "Group size" },
  { id: "amount", field: "amount_band", label: "Amount" },
];

export const CAUTION_LINE = "Counts are share of posts, not of people. Reviews are not a random sample.";

export const KPI_HELPERS = {
  posts: "Every tagged post in this view.",
  positive: "Said splitting or settling went smoothly.",
  complaints: "Sounded frustrated or annoyed about money.",
  settled: "No real obstacle on the way to settling.",
  needs: "Posts naming something that should work better.",
} as const;

// Fixed palette: green for positive, amber for neutral, red for complaints.
// "Never reuse red for positive" — success / settled_smoothly always get green.
export function colorFor(field: FieldKey, value: string): string {
  if (value === UNCLEAR_VALUE) return DASH_COLORS.grey;
  if (field === "sentiment_type") {
    if (value === "success") return DASH_COLORS.positive;
    if (value === "neutral") return DASH_COLORS.neutral;
    if (value === "complaint") return DASH_COLORS.complaint;
    return DASH_COLORS.bar;
  }
  if (field === "stuck_step") {
    if (value === "settled_smoothly") return DASH_COLORS.positive;
    return DASH_COLORS.complaint;
  }
  if (field === "settle_method") {
    if (value === "in_app") return DASH_COLORS.positive;
    if (value === "not_settled") return DASH_COLORS.complaint;
    if (value === "not_mentioned") return DASH_COLORS.neutral;
    return DASH_COLORS.bar;
  }
  if (value === "unknown") return DASH_COLORS.neutral;
  return DASH_COLORS.bar;
}

export function pct(n: number, total: number): number {
  return total ? Math.round((n / total) * 100) : 0;
}

export type CountRow = {
  value: string;
  label: string;
  count: number;
  percent: number;
  color: string;
};

// Order rows by the codebook, with "unclear" always last. When hideUnclear is on,
// drop that row and recalculate percentages over only the clear-label posts.
export function countRows<T>(
  list: T[],
  field: FieldKey,
  get: (item: T) => string,
  hideUnclear = false,
): { total: number; clear: number; clearLine: string; rows: CountRow[] } {
  const counts: Record<string, number> = {};
  for (const item of list) {
    const v = get(item);
    counts[v] = (counts[v] ?? 0) + 1;
  }
  const clear = clearCount(list, field, get);
  const total = hideUnclear ? clear : list.length;
  const order = FIELDS.find((f) => f.key === field)?.values.map((v) => v.value) ?? [];
  const skip = (k: string) => hideUnclear && k === UNCLEAR_VALUE;
  const keys = order
    .filter((k) => counts[k] && !skip(k))
    .concat(Object.keys(counts).filter((k) => !order.includes(k) && !skip(k)))
    .sort((a, b) => Number(a === UNCLEAR_VALUE) - Number(b === UNCLEAR_VALUE));
  return {
    total,
    clear,
    clearLine: clearLabelLine(clear, list.length),
    rows: keys.map((value) => ({
      value,
      label: labelFor(field, value),
      count: counts[value],
      percent: pct(counts[value], total),
      color: colorFor(field, value),
    })),
  };
}
