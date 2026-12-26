import { FIELD_KEYS, allowedValues, fallbackValue } from "./codebook.ts";
import type { FieldKey } from "./codebook.ts";
import type { Tags } from "./analyze.ts";

export type RawResult = Record<string, unknown>;

export type CleanResult = {
  id: string;
  tags: Tags;
  reason: string;
  quote: string;
  confidence: "low" | "medium" | "high";
  fixed: FieldKey[]; // fields where the model returned a value outside the codebook
};

// Pulls the JSON array out of a model reply, tolerating stray text or code fences.
export function extractJsonArray(text: string): unknown[] {
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start === -1 || end === -1 || end < start) throw new Error("No JSON array in model reply");
  const parsed = JSON.parse(text.slice(start, end + 1));
  if (!Array.isArray(parsed)) throw new Error("Model reply was not an array");
  return parsed;
}

// Forces every label into the codebook. Anything invalid is replaced by the field's fallback and reported.
export function cleanResult(raw: RawResult): CleanResult {
  const tags = {} as Tags;
  const fixed: FieldKey[] = [];
  for (const key of FIELD_KEYS) {
    const v = typeof raw[key] === "string" ? (raw[key] as string).trim() : "";
    if (allowedValues(key).includes(v)) {
      tags[key] = v;
    } else {
      tags[key] = fallbackValue(key);
      fixed.push(key);
    }
  }
  const conf = raw.confidence;
  return {
    id: String(raw.id ?? ""),
    tags,
    reason: typeof raw.reason === "string" ? raw.reason.slice(0, 300) : "",
    quote: typeof raw.quote === "string" ? raw.quote.slice(0, 160) : "",
    confidence: conf === "high" || conf === "medium" || conf === "low" ? conf : "low",
    fixed,
  };
}
