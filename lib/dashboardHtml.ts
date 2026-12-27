import { FIELDS } from "./codebook.ts";

// Final labels only: AI tags plus any human overrides. No full post text.
export type DashboardPost = {
  id: string;
  group_type: string;
  sentiment_type: string;
  stuck_step: string;
  settle_method: string;
  trust_signal: string;
  awkwardness: string;
  amount_band: string;
  group_size: string;
  quote: string;
  reason: string;
  confidence: string;
};

export type DashboardInput = {
  posts: DashboardPost[];
  influence: Record<string, number>; // 1 / 3 / 5 per stuck step
  hasDemoPosts: boolean;
  date: string; // YYYY-MM-DD
};

function safeJson(value: unknown): string {
  // Escaping "<" (and ">", "&") keeps any post text inside the JSON script tag.
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

function esc(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function optionsFor(field: "group_type" | "sentiment_type", labels: Record<string, Record<string, string>>): string {
  const fieldDef = FIELDS.find((f) => f.key === field)!;
  return `<option value="">All</option>` + fieldDef.values
    .map((v) => `<option value="${esc(v.value)}">${esc(labels[field]?.[v.value] ?? v.label)}</option>`)
    .join("");
}

export function buildDashboardHtml(input: DashboardInput): string {
  const fieldLabels: Record<string, string> = {};
  const valueLabels: Record<string, Record<string, string>> = {};
  for (const f of FIELDS) {
    fieldLabels[f.key] = f.label;
    valueLabels[f.key] = Object.fromEntries(f.values.map((v) => [v.value, v.label]));
  }

  const payload = {
    posts: input.posts,
    influence: input.influence,
    fieldLabels,
    valueLabels,
    hasDemoPosts: input.hasDemoPosts,
    date: input.date,
  };

  const count = input.posts.length;
  const cautions = [
    "Public posts over-represent complaints, and quick settlements are rarely posted. Read this as a pattern, not a measurement.",
    ...(count < 30 ? ["Early read: fewer than 30 posts."] : []),
    ...(input.hasDemoPosts ? ["Includes made-up demo posts, not real evidence."] : []),
  ].map((c) => `<p>${esc(c)}</p>`).join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Shared-Expense Discovery Engine</title>
<style>
:root {
  color-scheme: light;
  --bg: #f8f9fa;
  --surface: #ffffff;
  --text: #202124;
  --secondary: #5f6368;
  --line: #dadce0;
  --primary: #1a73e8;
  --track: #e8eaed;
  --warn-bg: #fef7e0;
  --warn-text: #8a5a00;
  --warn-line: #f9ab00;
}
@media (prefers-color-scheme: dark) {
  :root {
    color-scheme: dark;
    --bg: #202124;
    --surface: #292a2d;
    --text: #e8eaed;
    --secondary: #9aa0a6;
    --line: #3c4043;
    --primary: #8ab4f8;
    --track: #3c4043;
    --warn-bg: #3d3216;
    --warn-text: #fdd663;
    --warn-line: #f9ab00;
  }
}
* { box-sizing: border-box; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font-family: "Google Sans Flex", Roboto, system-ui, sans-serif;
  font-size: 15px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
}
.wrap { max-width: 960px; margin: 0 auto; padding: 24px 16px 32px; }
h1, h2 { font-weight: 500; margin: 0; }
h1 { font-size: 24px; }
h2 { font-size: 16px; margin-bottom: 10px; }
.sub { color: var(--secondary); font-size: 14px; margin: 4px 0 16px; }
.banner {
  border-left: 4px solid var(--warn-line);
  background: var(--warn-bg);
  color: var(--warn-text);
  border-radius: 8px;
  padding: 12px 16px;
  font-size: 13px;
  margin-bottom: 14px;
}
.banner p + p { margin-top: 6px; }
.card {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 16px;
  padding: 16px;
  margin-bottom: 12px;
}
.answer-reason { font-size: 22px; font-weight: 500; margin: 0 0 4px; }
.answer-line { color: var(--secondary); margin: 0; }
.filters { display: flex; flex-wrap: wrap; gap: 12px; align-items: end; margin-bottom: 12px; }
.filter { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--secondary); }
select {
  min-height: 44px;
  min-width: 180px;
  padding: 8px 14px;
  border: 1px solid var(--line);
  border-radius: 9999px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
}
:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.showing { margin-left: auto; color: var(--secondary); font-size: 14px; }
.charts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.bar-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 2px 8px;
  font-size: 13px;
  margin-bottom: 9px;
}
.bar-row:last-child { margin-bottom: 0; }
.bar-label { color: var(--secondary); overflow-wrap: anywhere; }
.bar-count { color: var(--text); font-weight: 500; white-space: nowrap; }
.bar-track { grid-column: 1 / -1; height: 10px; border-radius: 9999px; background: var(--track); overflow: hidden; }
.bar-fill { height: 100%; background: var(--primary); border-radius: 9999px; }
.empty { color: var(--secondary); font-size: 13px; margin: 0; }
.quotes { margin: 0; padding: 0; list-style: none; }
.quotes li { padding: 6px 0; border-top: 1px solid var(--line); font-size: 13px; }
.quotes li:first-child { border-top: 0; padding-top: 0; }
.quote-id { color: var(--secondary); margin-right: 8px; }
footer { color: var(--secondary); font-size: 12px; text-align: center; padding: 8px 0 0; }
[hidden] { display: none !important; }
@media (max-width: 760px) {
  .charts { grid-template-columns: minmax(0, 1fr); }
  .showing { margin-left: 0; }
  select { width: 100%; }
}
@page { size: A4 portrait; margin: 10mm; }
@media print {
  :root {
    color-scheme: light;
    --bg: #ffffff;
    --surface: #ffffff;
    --text: #202124;
    --secondary: #5f6368;
    --line: #dadce0;
    --primary: #1a73e8;
    --track: #e8eaed;
    --warn-bg: #ffffff;
    --warn-text: #202124;
  }
  body { background: #ffffff; color: #202124; font-size: 11px; }
  .wrap { padding: 0; max-width: none; }
  h1 { font-size: 18px; }
  .sub, .banner { margin-bottom: 8px; }
  .banner { padding: 8px 12px; }
  .card { padding: 8px 12px; margin-bottom: 8px; border-radius: 8px; break-inside: avoid; }
  .answer-reason { font-size: 16px; }
  .filters { display: none; }
  .charts { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
  .chart { padding: 8px 10px; }
  h2 { font-size: 13px; margin-bottom: 6px; }
  .bar-row { margin-bottom: 4px; font-size: 9px; }
  .bar-track { height: 6px; }
  .quotes li { padding: 3px 0; font-size: 10px; }
  footer { padding-top: 4px; font-size: 10px; }
}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <h1>Shared-Expense Discovery Engine</h1>
    <p class="sub">Based on ${count} posts, generated ${esc(input.date)}</p>
  </header>
  <div class="banner" role="note">${cautions}</div>
  <div class="card">
    <h2>Where to focus first</h2>
    <p class="answer-reason" id="answer-reason"></p>
    <p class="answer-line" id="answer-line"></p>
  </div>
  <div class="filters" aria-label="Filter results">
    <label class="filter" for="group-type">${esc(fieldLabels.group_type)}
      <select id="group-type">${optionsFor("group_type", valueLabels)}</select>
    </label>
    <label class="filter" for="post-type">${esc(fieldLabels.sentiment_type)}
      <select id="post-type">${optionsFor("sentiment_type", valueLabels)}</select>
    </label>
    <span class="showing" id="showing" role="status"></span>
  </div>
  <div class="charts">
    <div class="card chart">
      <h2>Why expenses stay unpaid</h2>
      <div id="chart-reasons"></div>
    </div>
    <div class="card chart">
      <h2>How people paid</h2>
      <div id="chart-paid"></div>
    </div>
    <div class="card chart">
      <h2>What people posted</h2>
      <div id="chart-posted"></div>
    </div>
  </div>
  <section class="card" id="quotes" hidden>
    <h2>In their words</h2>
    <ul class="quotes" id="quotes-list"></ul>
  </section>
  <footer>Student case study. Not affiliated with or endorsed by Google.</footer>
</div>
<script id="dashboard-data" type="application/json">${safeJson(payload)}</script>
<script>
(function () {
  var data = JSON.parse(document.getElementById("dashboard-data").textContent);
  var posts = data.posts, influence = data.influence, valueLabels = data.valueLabels;
  var groupSel = document.getElementById("group-type");
  var postSel = document.getElementById("post-type");

  function label(field, value) {
    return (valueLabels[field] && valueLabels[field][value]) || value || "—";
  }
  function counts(list, field) {
    var out = {};
    list.forEach(function (p) { var v = p[field]; out[v] = (out[v] || 0) + 1; });
    return out;
  }
  function renderBars(el, entries, field, total) {
    el.textContent = "";
    if (!total) {
      var empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = "No posts in this selection.";
      el.appendChild(empty);
      return;
    }
    entries.forEach(function (entry) {
      var v = entry[0], n = entry[1];
      var row = document.createElement("div");
      row.className = "bar-row";
      var lab = document.createElement("span");
      lab.className = "bar-label";
      lab.textContent = label(field, v);
      var cnt = document.createElement("span");
      cnt.className = "bar-count";
      cnt.textContent = n + " of " + total;
      var track = document.createElement("div");
      track.className = "bar-track";
      var fill = document.createElement("div");
      fill.className = "bar-fill";
      fill.style.width = (n / total * 100) + "%";
      track.appendChild(fill);
      row.appendChild(lab);
      row.appendChild(cnt);
      row.appendChild(track);
      el.appendChild(row);
    });
  }
  function orderOf(field, c) {
    return Object.keys(valueLabels[field] || {}).concat(
      Object.keys(c).filter(function (k) { return !(valueLabels[field] && valueLabels[field][k]); })
    );
  }
  function rank(list) {
    var c = counts(list, "stuck_step");
    var blocked = Object.keys(c).filter(function (k) { return k !== "settled_smoothly" && k !== "unclear"; });
    var total = blocked.reduce(function (s, k) { return s + c[k]; }, 0);
    if (!total) return { top: null, total: 0, ranked: [] };
    var ranked = blocked.map(function (step) {
      var share = (c[step] / total) * 100;
      var w = influence[step] == null ? 3 : influence[step];
      return { step: step, count: c[step], share: share, influence: w, score: share * w };
    }).sort(function (a, b) { return b.score - a.score; });
    return { top: ranked[0], total: total, ranked: ranked };
  }
  function render() {
    var list = posts.filter(function (p) {
      return (!groupSel.value || p.group_type === groupSel.value) &&
        (!postSel.value || p.sentiment_type === postSel.value);
    });
    document.getElementById("showing").textContent = "Showing " + list.length + " of " + posts.length + " posts";
    var r = rank(list);
    var reasonEl = document.getElementById("answer-reason");
    var lineEl = document.getElementById("answer-line");
    if (r.top) {
      reasonEl.textContent = label("stuck_step", r.top.step);
      lineEl.textContent = "Happens in " + r.top.count + " of " + r.total + " stuck posts, " +
        (r.top.influence === 1 ? "but the app can do little about it." : "and the app can help.");
    } else {
      reasonEl.textContent = "No stuck posts in this selection";
      lineEl.textContent = "";
    }
    renderBars(
      document.getElementById("chart-reasons"),
      r.ranked.map(function (o) { return [o.step, o.count]; }),
      "stuck_step",
      r.total
    );
    var paid = counts(list, "settle_method");
    renderBars(
      document.getElementById("chart-paid"),
      orderOf("settle_method", paid).map(function (k) { return [k, paid[k] || 0]; }),
      "settle_method",
      list.length
    );
    var posted = counts(list, "sentiment_type");
    renderBars(
      document.getElementById("chart-posted"),
      orderOf("sentiment_type", posted).map(function (k) { return [k, posted[k] || 0]; }),
      "sentiment_type",
      list.length
    );
    var quotesSection = document.getElementById("quotes");
    var quotesList = document.getElementById("quotes-list");
    quotesList.textContent = "";
    var quotes = r.top ? list.filter(function (p) {
      return p.stuck_step === r.top.step && p.quote;
    }).slice(0, 3) : [];
    if (quotes.length === 0) {
      quotesSection.hidden = true;
    } else {
      quotesSection.hidden = false;
      quotes.forEach(function (p) {
        var li = document.createElement("li");
        var id = document.createElement("span");
        id.className = "quote-id";
        id.textContent = p.id;
        var q = document.createElement("span");
        q.textContent = "“" + p.quote + "”";
        li.appendChild(id);
        li.appendChild(q);
        quotesList.appendChild(li);
      });
    }
  }
  groupSel.addEventListener("change", render);
  postSel.addEventListener("change", render);
  render();
})();
</script>
</body>
</html>`;
}
