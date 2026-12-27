import test from "node:test";
import assert from "node:assert/strict";
import { parseCSV, toCSV } from "../lib/csv.ts";
import { cleanResult, extractJsonArray } from "../lib/validate.ts";
import { agreement, rankOpportunities, countBy, effective, needsALook } from "../lib/analyze.ts";
import type { Tagged } from "../lib/analyze.ts";

const baseTags = {
  sentiment_type: "complaint",
  group_type: "trip",
  stuck_step: "intent_delay",
  settle_method: "not_settled",
  role: "payer",
  trust_signal: "not_mentioned",
  awkwardness: "yes",
  amount_band: "large",
  group_size: "small",
};

function mk(id: string, over: Partial<typeof baseTags> = {}, extra: Partial<Tagged> = {}): Tagged {
  return { id, source: "t", text: "x", tags: { ...baseTags, ...over } as Tagged["tags"], reason: "", quote: "", confidence: "high", ...extra };
}

test("csv round trip with quotes, commas and newlines", () => {
  const rows = [["id", "text"], ["1", 'He said "pay me", twice\nnext line']];
  assert.deepEqual(parseCSV(toCSV(rows)), rows);
});

test("extractJsonArray tolerates fences and chatter", () => {
  const arr = extractJsonArray('Here you go:\n```json\n[{"id":"a"}]\n```');
  assert.equal(arr.length, 1);
});

test("extractJsonArray throws when there is no array", () => {
  assert.throws(() => extractJsonArray("sorry, cannot"));
});

test("cleanResult replaces out-of-codebook values and reports them", () => {
  const r = cleanResult({ id: "a", ...baseTags, stuck_step: "made_up_value", confidence: "sure" });
  assert.equal(r.tags.stuck_step, "unclear");
  assert.deepEqual(r.fixed, ["stuck_step"]);
  assert.equal(r.confidence, "low");
});

test("agreement uses the AI original labels, not overrides", () => {
  const items = [
    mk("a", {}, { gold: { stuck_step: "intent_delay" }, overrides: { stuck_step: "unseen" } }),
    mk("b", {}, { gold: { stuck_step: "unseen" } }),
  ];
  const a = agreement(items, ["stuck_step"])[0];
  assert.equal(a.compared, 2);
  assert.equal(a.matches, 1);
  assert.equal(a.mismatches[0].id, "b");
});

test("effective applies overrides and countBy counts them", () => {
  const t = mk("a", {}, { overrides: { stuck_step: "unseen" } });
  assert.equal(effective(t).stuck_step, "unseen");
  assert.deepEqual(countBy([t], "stuck_step"), { unseen: 1 });
});

test("rankOpportunities excludes smooth and unclear, weights by influence", () => {
  const items = [
    mk("1", { stuck_step: "intent_delay" }),
    mk("2", { stuck_step: "intent_delay" }),
    mk("3", { stuck_step: "unseen" }),
    mk("4", { stuck_step: "settled_smoothly" }),
    mk("5", { stuck_step: "unclear" }),
  ];
  const ranked = rankOpportunities(items, { intent_delay: 1, unseen: 5 });
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].step, "unseen");
  assert.ok(ranked.every((r) => r.step !== "settled_smoothly" && r.step !== "unclear"));
});

test("needsALook flags low confidence, fixed fields, unclear stuck step and user edits", () => {
  assert.equal(needsALook(mk("clean")), false);
  assert.equal(needsALook(mk("low", {}, { confidence: "low" })), true);
  assert.equal(needsALook(mk("fixed", {}, { fixed: ["stuck_step"] })), true);
  assert.equal(needsALook(mk("unclear", { stuck_step: "unclear" })), true);
  assert.equal(needsALook(mk("edited", {}, { overrides: { group_type: "couple" } })), true);
});
