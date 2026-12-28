import test from "node:test";
import assert from "node:assert/strict";
import { parseCSV, toCSV } from "../lib/csv.ts";
import { cleanResult, extractJsonArray, sanitizeNote } from "../lib/validate.ts";
import { agreement, rankOpportunities, countBy, effective, needsALook } from "../lib/analyze.ts";
import type { Tagged } from "../lib/analyze.ts";
import { validateThemes } from "../lib/themes.ts";
import { FIELD_KEYS, TEXT_FIELD_KEYS, buildSystemPrompt } from "../lib/codebook.ts";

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
  expectation: "pays_soon",
  time_to_settle: "unknown",
};

function mk(id: string, over: Partial<typeof baseTags> = {}, extra: Partial<Tagged> = {}): Tagged {
  return {
    id,
    source: "t",
    text: "x",
    tags: { ...baseTags, ...over } as Tagged["tags"],
    notes: { what_was_said: "", unmet_need: "" },
    reason: "",
    quote: "",
    confidence: "high",
    ...extra,
  };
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

test("codebook includes the new fields and text fields in the prompt", () => {
  assert.ok(FIELD_KEYS.includes("expectation"));
  assert.ok(FIELD_KEYS.includes("time_to_settle"));
  assert.deepEqual(TEXT_FIELD_KEYS, ["what_was_said", "unmet_need"]);
  const prompt = buildSystemPrompt();
  assert.ok(prompt.includes('"expectation"'));
  assert.ok(prompt.includes('"time_to_settle"'));
  assert.ok(prompt.includes('"what_was_said"'));
  assert.ok(prompt.includes('"unmet_need"'));
  assert.ok(prompt.includes("Never include names, phone numbers, UPI IDs"));
});

test("sanitizeNote removes 10-digit numbers and UPI handles", () => {
  assert.equal(
    sanitizeNote("Call 9876543210 or pay name@bank please"),
    "Call [removed] or pay [removed] please",
  );
  assert.equal(sanitizeNote("  wants a clear record  "), "wants a clear record");
  assert.equal(sanitizeNote("x".repeat(200)).length, 160);
});

test("cleanResult replaces out-of-codebook values, reports them and returns sanitized notes", () => {
  const r = cleanResult({
    id: "a",
    ...baseTags,
    stuck_step: "made_up_value",
    confidence: "sure",
    what_was_said: "  they said send 9876543210 to ravi@okaxis  ",
    unmet_need: "  wants to see who has actually paid  ",
  });
  assert.equal(r.tags.stuck_step, "unclear");
  assert.deepEqual(r.fixed, ["stuck_step"]);
  assert.equal(r.confidence, "low");
  assert.deepEqual(r.notes, {
    what_was_said: "they said send [removed] to [removed]",
    unmet_need: "wants to see who has actually paid",
  });
});

test("cleanResult returns empty notes when text fields are missing", () => {
  const r = cleanResult({ id: "a", ...baseTags });
  assert.deepEqual(r.notes, { what_was_said: "", unmet_need: "" });
});

test("validateThemes drops unknown ids, sends missing ids to Other and caps names", () => {
  const themes = validateThemes(
    [
      { name: "Wants a clear payment record", description: "People want to see who paid.", ids: ["a", "b", "ghost"] },
      { name: "A name that is much too long and should be truncated at sixty characters exactly here", description: "Another need.", ids: ["c"] },
    ],
    ["a", "b", "c", "d"],
  );
  assert.ok(themes.length <= 6);
  assert.equal(themes.length, 3);
  assert.deepEqual(themes[0].ids, ["a", "b"]);
  assert.ok(themes[1].name.length <= 60);
  const other = themes.find((t) => t.name === "Other");
  assert.ok(other);
  assert.deepEqual(other.ids, ["d"]);
  const all = themes.flatMap((t) => t.ids);
  assert.equal(new Set(all).size, 4);
  assert.ok(!all.includes("ghost"));
});

test("validateThemes adds missing ids to an existing Other bucket", () => {
  const themes = validateThemes(
    [
      { name: "Clear balances", description: "See who paid.", ids: ["a"] },
      { name: "Other", description: "Odd ones.", ids: ["b"] },
    ],
    ["a", "b", "c"],
  );
  assert.equal(themes.length, 2);
  assert.deepEqual(themes.find((t) => t.name === "Other")?.ids, ["b", "c"]);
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
