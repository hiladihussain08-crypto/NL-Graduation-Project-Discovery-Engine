import test from "node:test";
import assert from "node:assert/strict";
import { buildDashboardHtml } from "../lib/dashboardHtml.ts";
import type { DashboardPost, DashboardInput } from "../lib/dashboardHtml.ts";

function post(over: Partial<DashboardPost> = {}): DashboardPost {
  return {
    id: "p1",
    group_type: "trip",
    sentiment_type: "complaint",
    stuck_step: "paid_not_recorded",
    settle_method: "direct_upi",
    trust_signal: "not_mentioned",
    awkwardness: "no",
    amount_band: "medium",
    group_size: "small",
    quote: "the app still shows I owe",
    reason: "Paid outside the app but the balance stayed open.",
    confidence: "high",
    ...over,
  };
}

function embedded(html: string): any {
  const m = html.match(/<script id="dashboard-data" type="application\/json">([\s\S]*?)<\/script>/);
  assert.ok(m, "embedded JSON script tag exists");
  return JSON.parse(m[1]);
}

const fullPostText = "Came back from Goa three weeks ago and paid 48,000 for the villa while everyone kept saying they would send money tonight and then nothing happened at all.";

const input: DashboardInput = {
  posts: [
    post(),
    post({ id: "p2", group_type: "flatmates", sentiment_type: "success", stuck_step: "settled_smoothly", confidence: "medium" }),
    post({ id: "p3", group_type: "trip", sentiment_type: "complaint", stuck_step: "added_late", confidence: "low" }),
  ],
  influence: { paid_not_recorded: 5, added_late: 5 },
  hasDemoPosts: true,
  date: "2026-12-27",
};

test("output contains the post count, required copy and no external requests", () => {
  const html = buildDashboardHtml(input);
  assert.ok(html.includes("Based on 3 posts, generated 2026-12-27"));
  assert.ok(html.includes("Public posts over-represent complaints, and quick settlements are rarely posted. Read this as a pattern, not a measurement."));
  assert.ok(html.includes("Early read: fewer than 30 posts."));
  assert.ok(html.includes("Includes made-up demo posts, not real evidence."));
  assert.ok(html.includes("Where to focus first"));
  assert.ok(html.includes("Why expenses stay unpaid"));
  assert.ok(html.includes("How people paid"));
  assert.ok(html.includes("What people posted"));
  assert.ok(html.includes("Student case study. Not affiliated with or endorsed by Google."));
  assert.ok(html.includes("prefers-color-scheme"));
  assert.ok(html.includes("@media print"));
  assert.ok(!/https?:\/\/|<link\b|fetch\s*\(/i.test(html), "no external requests");
});

test("embedded JSON parses back to the same number of items with final labels only", () => {
  const html = buildDashboardHtml(input);
  const data = embedded(html);
  assert.equal(data.posts.length, input.posts.length);
  assert.deepEqual(data.posts, input.posts);
  assert.equal(data.influence.paid_not_recorded, 5);
  assert.equal(data.fieldLabels.group_type, "Group type");
  assert.equal(data.valueLabels.stuck_step.paid_not_recorded, "Paid but not marked settled");
  assert.ok(data.posts.every((p: any) => !("text" in p)));
});

test("a quote containing </script><b> does not add a script tag or break the page", () => {
  const html = buildDashboardHtml({ ...input, posts: [post({ quote: "</script><b>oops</b>" })] });
  assert.equal((html.match(/<script\b/g) ?? []).length, 2);
  assert.equal((html.match(/<\/script>/g) ?? []).length, 2);
  assert.ok(!html.includes("</script><b>"));
  assert.equal(embedded(html).posts[0].quote, "</script><b>oops</b>");
});

test("full post text is not present in the output", () => {
  const html = buildDashboardHtml({ ...input, posts: [post()] });
  assert.ok(!html.includes(fullPostText));
  assert.ok(!html.includes("\"text\""));
});
