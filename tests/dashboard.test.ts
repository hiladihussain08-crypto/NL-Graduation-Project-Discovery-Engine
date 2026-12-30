import test from "node:test";
import assert from "node:assert/strict";
import { buildDashboardHtml } from "../lib/dashboardHtml.ts";
import type { DashboardPost, DashboardInput } from "../lib/dashboardHtml.ts";
import {
  CAUTION_LINE,
  DASH_COLORS,
  EXPLORER_FILTERS,
  HIDE_UNCLEAR_LABEL,
  KPI_HELPERS,
  clearCount,
  colorFor,
  countRows,
  pct,
} from "../lib/analytics.ts";
import { labelFor } from "../lib/codebook.ts";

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
    role: "payer",
    expectation: "app_tracks",
    time_to_settle: "weeks",
    what_was_said: "Everyone said they would pay tomorrow.",
    unmet_need: "wants to see who has actually paid",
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
  themes: [
    { name: "See who paid", description: "People want a clear record of settled balances.", ids: ["p1", "p2"] },
    { name: "Other", description: "Needs that did not fit another theme.", ids: ["p3"] },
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
  for (const k of ["Posts analyzed", "Positive posts", "Complaints", "Settled smoothly", "Needs people mention"]) {
    assert.ok(html.includes(k), `KPI label ${k}`);
  }
  for (const k of Object.values(KPI_HELPERS)) assert.ok(html.includes(k), `KPI helper ${k}`);
  for (const t of ["Mood", "Where it got stuck", "How they settled", "Group type"]) {
    assert.ok(html.includes(t), `chart/table title ${t}`);
  }
  assert.ok(html.includes(CAUTION_LINE));
  assert.ok(html.includes("<th>Label</th><th>Count</th><th>Percent</th>"));
  assert.ok(html.includes("<th>ID</th><th>Mood</th><th>Group</th><th>Stuck step</th><th>Unmet need</th><th>What was said</th>"));
  assert.ok(html.includes("Clear filters"));
  assert.ok(html.includes("Download filtered table (CSV)"));
  assert.ok(html.includes("Download needs (CSV)"));
  assert.ok(html.includes('list.length + " matches"'));
  assert.ok(html.includes("What people wish existed"));
  assert.ok(html.includes("More detail"));
  assert.ok(html.includes("What they expected"));
  assert.ok(html.includes("How long it took"));
  assert.ok(html.includes("Who posted"));
  assert.ok(html.includes("What people say to each other"));
  assert.ok(html.includes("Student case study. Not affiliated with or endorsed by Google."));
  assert.ok(html.includes("prefers-color-scheme"));
  assert.ok(html.includes("@media print"));
  assert.ok(!/https?:\/\/|<link\b|fetch\s*\(/i.test(html), "no external requests");
});

test("five filters and recomputing panels are present", () => {
  const html = buildDashboardHtml(input);
  for (const f of EXPLORER_FILTERS) {
    assert.ok(html.includes(`id="${f.id}"`), `filter ${f.id}`);
  }
  assert.ok(html.includes('id="kpis"'));
  for (const field of ["sentiment_type", "stuck_step", "settle_method", "group_type"]) {
    assert.ok(html.includes(`id="chart-${field}"`), `chart ${field}`);
    assert.ok(html.includes(`id="table-${field}"`), `table ${field}`);
  }
  assert.ok(html.includes('id="explorer-body"'));
  assert.ok(html.includes('id="matches"'));
  assert.ok(html.includes('id="clear-filters"'));
  assert.ok(html.includes('id="download-table"'));
  assert.ok(html.includes('id="needs-list"'));
  assert.ok(html.includes('id="download-needs"'));
  assert.ok(html.includes('id="themes-list"'));
  assert.ok(html.includes('id="detail-expected"'));
  assert.ok(html.includes('id="detail-time"'));
  assert.ok(html.includes('id="detail-role"'));
  assert.ok(html.includes("n + \" of \" + total"), "count label on detail bars");
});

test("fixed colors: green for positive, amber for neutral, red for complaints", () => {
  const html = buildDashboardHtml(input);
  assert.equal(DASH_COLORS.positive, "#1e8e3e");
  assert.equal(DASH_COLORS.neutral, "#f9ab00");
  assert.equal(DASH_COLORS.complaint, "#d93025");
  assert.equal(colorFor("sentiment_type", "success"), "#1e8e3e");
  assert.equal(colorFor("sentiment_type", "neutral"), "#f9ab00");
  assert.equal(colorFor("sentiment_type", "complaint"), "#d93025");
  assert.equal(colorFor("stuck_step", "settled_smoothly"), "#1e8e3e");
  assert.ok(html.includes('"positive":"#1e8e3e"'));
  assert.ok(html.includes('"neutral":"#f9ab00"'));
  assert.ok(html.includes('"complaint":"#d93025"'));
  assert.ok(html.includes('if (value === "success") return colors.positive;'));
  assert.ok(html.includes('if (value === "settled_smoothly") return colors.positive;'));
  assert.ok(html.includes('if (value === "complaint") return colors.complaint;'));
});

test("count rows use labelFor labels, ordered counts and rounded share of posts", () => {
  const result = countRows(input.posts, "sentiment_type", (p) => p.sentiment_type);
  assert.equal(result.total, 3);
  assert.deepEqual(
    result.rows.map((r) => [r.label, r.count, r.percent]),
    [
      [labelFor("sentiment_type", "complaint"), 2, 67],
      [labelFor("sentiment_type", "success"), 1, 33],
    ],
  );
  assert.equal(pct(0, 0), 0);
  assert.equal(pct(1, 3), 33);
});

test("embedded JSON parses back to the same items with the new fields and themes", () => {
  const html = buildDashboardHtml(input);
  const data = embedded(html);
  assert.equal(data.posts.length, input.posts.length);
  assert.deepEqual(data.posts, input.posts);
  assert.deepEqual(data.themes, input.themes);
  assert.equal(data.influence.paid_not_recorded, 5);
  assert.equal(data.fieldLabels.group_type, "Group type");
  assert.equal(data.fieldLabels.expectation, "What they expected");
  assert.equal(data.fieldLabels.time_to_settle, "How long it took");
  assert.equal(data.valueLabels.stuck_step.paid_not_recorded, "Paid but not marked settled");
  assert.equal(data.valueLabels.stuck_step.unclear, "Can't tell from the post");
  assert.equal(data.colors.positive, "#1e8e3e");
  assert.equal(data.cautionLine, CAUTION_LINE);
  assert.equal(data.explorerFilters.length, 5);
  assert.equal(data.chartFields.length, 4);
  assert.ok(data.posts.every((p: any) => !("text" in p)));
});

test("a quote containing </script><b> does not add a script tag or break the page", () => {
  const html = buildDashboardHtml({ ...input, posts: [post({ quote: "</script><b>oops</b>" })] });
  assert.equal((html.match(/<script\b/g) ?? []).length, 2);
  assert.equal((html.match(/<\/script>/g) ?? []).length, 2);
  assert.ok(!html.includes("</script><b>"));
  assert.ok(html.includes("\\u003c/script\\u003e\\u003cb\\u003eoops\\u003c/b\\u003e"), "< escaped as \\u003c");
  assert.equal(embedded(html).posts[0].quote, "</script><b>oops</b>");
});

test("full post text is not present in the output", () => {
  const html = buildDashboardHtml({ ...input, posts: [post()] });
  assert.ok(!html.includes(fullPostText));
  assert.ok(!html.includes('"text"'));
});

test("inline dashboard script parses as valid JavaScript", () => {
  const html = buildDashboardHtml(input);
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  assert.doesNotThrow(() => new Function(scripts[0][1]));
});

test("unclear is labelled plainly, grey, and always last", () => {
  for (const field of ["stuck_step", "group_type", "role", "expectation"] as const) {
    assert.equal(labelFor(field, "unclear"), "Can't tell from the post");
    assert.equal(colorFor(field, "unclear"), "#80868b");
  }
  assert.equal(DASH_COLORS.grey, "#80868b");
  const list = [
    post({ id: "u1", stuck_step: "unclear" }),
    post({ id: "c1", stuck_step: "added_late" }),
    post({ id: "u2", stuck_step: "unclear" }),
  ];
  const all = countRows(list, "stuck_step", (p) => p.stuck_step);
  assert.equal(all.rows[all.rows.length - 1].value, "unclear");
  assert.equal(all.rows[all.rows.length - 1].label, "Can't tell from the post");
  assert.equal(all.rows[all.rows.length - 1].color, "#80868b");
  assert.equal(all.rows[all.rows.length - 1].percent, 67);
  assert.equal(all.clearLine, "1 of 3 posts have a clear label");
  assert.equal(clearCount(list, "stuck_step", (p) => p.stuck_step), 1);
});

test("hiding unclear drops the row and recalculates percentages over clear posts only", () => {
  const list = [
    post({ id: "c1", stuck_step: "added_late" }),
    post({ id: "c2", stuck_step: "unseen" }),
    post({ id: "u1", stuck_step: "unclear" }),
    post({ id: "u2", stuck_step: "unclear" }),
  ];
  const shown = countRows(list, "stuck_step", (p) => p.stuck_step, true);
  assert.equal(shown.total, 2);
  assert.equal(shown.clearLine, "2 of 4 posts have a clear label");
  assert.deepEqual(
    shown.rows.map((r) => [r.value, r.count, r.percent]),
    [["added_late", 1, 50], ["unseen", 1, 50]],
  );

  const html = buildDashboardHtml(input);
  assert.ok(html.includes(HIDE_UNCLEAR_LABEL));
  assert.ok(html.includes('id="hide-unclear"'));
  assert.ok(html.includes('role="switch"'));
  assert.ok(html.includes('"grey":"#80868b"'));
  assert.ok(html.includes('"unclearLabel":"Can\'t tell from the post"'));
  for (const field of ["sentiment_type", "stuck_step", "settle_method", "group_type"]) {
    assert.ok(html.includes(`id="clear-${field}"`));
  }
  assert.ok(html.includes('" of " + list.length + " posts have a clear label"'));
  assert.ok(html.includes('hide && k === unclearValue'));
});
