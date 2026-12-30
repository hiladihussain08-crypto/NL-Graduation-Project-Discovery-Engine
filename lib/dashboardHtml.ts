import { FIELDS, labelFor } from "./codebook.ts";
import {
  CAUTION_LINE,
  CHART_FIELDS,
  DASH_COLORS,
  EXPLORER_FILTERS,
  HIDE_UNCLEAR_LABEL,
  KPI_HELPERS,
  UNCLEAR_VALUE,
} from "./analytics.ts";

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
  role: string;
  expectation: string;
  time_to_settle: string;
  what_was_said: string;
  unmet_need: string;
  quote: string;
  reason: string;
  confidence: string;
};

export type NeedTheme = { name: string; description: string; ids: string[] };

export type DashboardInput = {
  posts: DashboardPost[];
  themes: NeedTheme[];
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

function optionsFor(field: string, labels: Record<string, Record<string, string>>): string {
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
    themes: input.themes,
    influence: input.influence,
    fieldLabels,
    valueLabels,
    colors: DASH_COLORS,
    kpiHelpers: KPI_HELPERS,
    cautionLine: CAUTION_LINE,
    chartFields: CHART_FIELDS,
    explorerFilters: EXPLORER_FILTERS,
    unclearValue: UNCLEAR_VALUE,
    unclearLabel: labelFor("stuck_step", UNCLEAR_VALUE),
    hideUnclearLabel: HIDE_UNCLEAR_LABEL,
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
  --positive: #1e8e3e;
  --neutral: #f9ab00;
  --complaint: #d93025;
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
h1, h2, h3 { font-weight: 500; margin: 0; }
h1 { font-size: 24px; }
h2 { font-size: 16px; margin-bottom: 10px; }
h3 { font-size: 14px; }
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
.kpi-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; margin-bottom: 12px; }
.kpi-card { margin-bottom: 0; padding: 12px; }
.kpi-label { color: var(--secondary); font-size: 12px; }
.kpi-value { font-size: 24px; font-weight: 500; line-height: 1.2; margin: 6px 0 4px; }
.kpi-pct { font-size: 14px; font-weight: 400; color: var(--secondary); }
.kpi-help { margin: 0; color: var(--secondary); font-size: 11px; line-height: 1.35; }
.filters { display: flex; flex-wrap: wrap; gap: 10px 12px; align-items: end; margin-bottom: 12px; }
.filter { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--secondary); flex: 1 1 140px; min-width: 0; }
select {
  min-height: 44px;
  width: 100%;
  padding: 8px 14px;
  border: 1px solid var(--line);
  border-radius: 9999px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
}
:focus-visible, summary:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.showing { flex: 1 1 100%; color: var(--secondary); font-size: 14px; }
.actions { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
.action-btn {
  min-height: 36px;
  padding: 6px 14px;
  border: 1px solid var(--line);
  border-radius: 9999px;
  background: transparent;
  color: var(--primary);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.action-btn:hover:not(:disabled) { background: var(--track); }
.action-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.toggle-switch {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 8px 0;
  margin-bottom: 8px;
  border: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}
.toggle-track {
  position: relative;
  display: inline-block;
  width: 40px;
  height: 22px;
  border: 1px solid var(--secondary);
  border-radius: 9999px;
  background: var(--track);
  transition: background-color 150ms ease, border-color 150ms ease;
}
.toggle-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--secondary);
  transition: transform 150ms ease;
}
.toggle-switch[aria-checked="true"] .toggle-track { background: var(--primary); border-color: var(--primary); }
.toggle-switch[aria-checked="true"] .toggle-thumb { background: #ffffff; transform: translateX(18px); }
.clear-note { color: var(--secondary); font-size: 12px; margin: 8px 0 0; }
.charts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-bottom: 12px; }
.chart, .count-table { margin-bottom: 0; }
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
.donut-wrap { display: flex; gap: 14px; align-items: center; flex-wrap: wrap; }
.donut-chart {
  width: 116px;
  height: 116px;
  border-radius: 50%;
  background: var(--track);
  display: grid;
  place-items: center;
  flex: 0 0 auto;
}
.donut-hole {
  width: 78px;
  height: 78px;
  border-radius: 50%;
  background: var(--surface);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}
.donut-total { font-size: 22px; font-weight: 500; }
.donut-caption { color: var(--secondary); font-size: 11px; }
.donut-legend { list-style: none; margin: 0; padding: 0; flex: 1 1 130px; font-size: 13px; }
.donut-legend li { display: flex; align-items: center; gap: 8px; }
.donut-legend li + li { margin-top: 6px; }
.donut-legend strong { margin-left: auto; white-space: nowrap; font-weight: 500; }
.legend-dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }
.caution-line { color: var(--secondary); font-size: 13px; margin: 0 0 12px; }
.count-tables { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-bottom: 12px; }
.count-tables h3 { margin-bottom: 8px; }
.count-tables th:not(:first-child), .count-tables td:not(:first-child) { text-align: right; white-space: nowrap; }
.count-tables td:first-child, .dot-cell { display: flex; align-items: center; gap: 8px; }
.explorer-table { overflow-x: auto; margin-top: 8px; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th, td { text-align: left; padding: 7px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
th { color: var(--secondary); font-weight: 500; white-space: nowrap; }
.empty { color: var(--secondary); font-size: 13px; margin: 0; }
.theme-row { padding: 10px 0; border-top: 1px solid var(--line); }
.theme-row:first-child { border-top: 0; padding-top: 0; }
.theme-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 12px; }
.theme-description { color: var(--secondary); font-size: 13px; margin: 2px 0 6px; }
.theme-example { color: var(--secondary); font-size: 12px; font-style: italic; margin-top: 4px; }
.needs-list { margin: 0; padding: 0; list-style: none; font-size: 13px; }
.needs-list li + li { margin-top: 4px; }
.quotes { margin: 0; padding: 0; list-style: none; }
.quotes li { padding: 6px 0; border-top: 1px solid var(--line); font-size: 13px; }
.quotes li:first-child { border-top: 0; padding-top: 0; }
.quote-id { color: var(--secondary); margin-right: 8px; }
.notes { margin: 0; padding-left: 18px; font-size: 13px; color: var(--text); }
.notes li + li { margin-top: 4px; }
.detail-wrap { padding: 0; }
.detail-wrap summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 48px;
  padding: 0 16px;
  cursor: pointer;
  font-size: 16px;
  font-weight: 500;
}
.detail-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 24px; padding: 0 16px 16px; border-top: 1px solid var(--line); }
.detail-grid > div { padding-top: 14px; }
footer { color: var(--secondary); font-size: 12px; text-align: center; padding: 8px 0 0; }
[hidden] { display: none !important; }
@media (max-width: 760px) {
  .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .charts, .count-tables, .detail-grid { grid-template-columns: minmax(0, 1fr); }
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
  body { background: #ffffff; color: #202124; font-size: 10px; line-height: 1.3; }
  .wrap { padding: 0; max-width: none; }
  h1 { font-size: 16px; }
  h2 { font-size: 12px; margin-bottom: 5px; }
  .sub, .banner { margin-bottom: 6px; }
  .banner { padding: 6px 10px; font-size: 9px; }
  .banner p + p { margin-top: 2px; }
  .card { padding: 7px 10px; margin-bottom: 6px; border-radius: 8px; break-inside: avoid; }
  .answer-reason { font-size: 14px; }
  .kpi-grid { grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 4px; }
  .kpi-card { padding: 6px; }
  .kpi-value { font-size: 14px; }
  .kpi-label, .kpi-help, .kpi-pct { font-size: 8px; }
  .filters, .actions, .toggle-switch { display: none; }
  .charts, .count-tables { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
  .bar-row { margin-bottom: 3px; font-size: 8px; }
  .bar-track { height: 5px; }
  .caution-line { font-size: 9px; margin-bottom: 6px; }
  .theme-row { padding: 4px 0; }
  .theme-description, .theme-example, .needs-list { font-size: 8px; margin: 1px 0 3px; }
  .quotes li, .notes, th, td { font-size: 8px; }
  footer { padding-top: 4px; font-size: 9px; }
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
  <div class="kpi-grid" id="kpis" aria-label="Headline numbers"></div>
  <div class="card">
    <h2>Where to focus first</h2>
    <p class="answer-reason" id="answer-reason"></p>
    <p class="answer-line" id="answer-line"></p>
  </div>
  <div class="filters" aria-label="Filter results">
    ${EXPLORER_FILTERS.map((f) => `<label class="filter" for="${f.id}">${esc(f.label)}
      <select id="${f.id}">${optionsFor(f.field, valueLabels)}</select>
    </label>`).join("\n    ")}
    <div class="showing actions">
      <strong id="matches"></strong>
      <button type="button" class="action-btn" id="clear-filters">Clear filters</button>
      <button type="button" class="action-btn" id="download-table">Download filtered table (CSV)</button>
    </div>
  </div>
  <button type="button" role="switch" id="hide-unclear" aria-checked="false" class="toggle-switch">
    <span class="toggle-track" aria-hidden="true"><span class="toggle-thumb"></span></span>
    <span>${esc(HIDE_UNCLEAR_LABEL)}</span>
  </button>
  <div class="charts" id="charts">
    ${CHART_FIELDS.map((c) => `<div class="card chart">
      <h2>${esc(c.title)}</h2>
      <div id="chart-${esc(c.field)}"></div>
      <p class="clear-note" id="clear-${esc(c.field)}"></p>
    </div>`).join("\n    ")}
  </div>
  <p class="caution-line">${esc(CAUTION_LINE)}</p>
  <div class="count-tables" id="count-tables">
    ${CHART_FIELDS.map((c) => `<div class="card count-table">
      <h3>${esc(c.title)}</h3>
      <table>
        <thead><tr><th>Label</th><th>Count</th><th>Percent</th></tr></thead>
        <tbody id="table-${esc(c.field)}"></tbody>
      </table>
    </div>`).join("\n    ")}
  </div>
  <section class="card" id="explorer">
    <h2>Explore posts</h2>
    <div class="explorer-table">
      <table>
        <thead><tr><th>ID</th><th>Mood</th><th>Group</th><th>Stuck step</th><th>Unmet need</th><th>What was said</th></tr></thead>
        <tbody id="explorer-body"></tbody>
      </table>
    </div>
  </section>
  <section class="card" id="themes" hidden>
    <h2>What people wish existed</h2>
    <div id="themes-list"></div>
  </section>
  <section class="card" id="needs">
    <div class="theme-head">
      <h2>Needs people mention</h2>
      <button type="button" class="action-btn" id="download-needs">Download needs (CSV)</button>
    </div>
    <p class="sub" id="needs-count"></p>
    <div id="needs-list"></div>
  </section>
  <section class="card" id="quotes" hidden>
    <h2>In their words</h2>
    <ul class="quotes" id="quotes-list"></ul>
  </section>
  <details class="card detail-wrap">
    <summary>More detail</summary>
    <div class="detail-grid">
      <div><h3>What they expected</h3><div id="detail-expected"></div></div>
      <div><h3>How long it took</h3><div id="detail-time"></div></div>
      <div><h3>Who posted</h3><div id="detail-role"></div></div>
      <div><h3>Do they trust the balances?</h3><div id="detail-trust"></div></div>
      <div><h3>Did it feel awkward?</h3><div id="detail-awkward"></div></div>
      <div><h3>What people say to each other</h3><ul class="notes" id="detail-notes"></ul></div>
    </div>
  </details>
  <footer>Student case study. Not affiliated with or endorsed by Google.</footer>
</div>
<script id="dashboard-data" type="application/json">${safeJson(payload)}</script>
<script>
(function () {
  var data = JSON.parse(document.getElementById("dashboard-data").textContent);
  var posts = data.posts, themes = data.themes, influence = data.influence, valueLabels = data.valueLabels;
  var colors = data.colors, kpiHelpers = data.kpiHelpers, chartFields = data.chartFields;
  var filters = data.explorerFilters, unclearValue = data.unclearValue;
  var hideUnclearBtn = document.getElementById("hide-unclear");
  var sels = {};
  filters.forEach(function (f) { sels[f.id] = document.getElementById(f.id); });

  function label(field, value) {
    if (value === unclearValue) return data.unclearLabel;
    return (valueLabels[field] && valueLabels[field][value]) || value || "—";
  }
  function counts(list, field) {
    var out = {};
    list.forEach(function (p) { var v = p[field]; out[v] = (out[v] || 0) + 1; });
    return out;
  }
  function pct(n, total) { return total ? Math.round(n / total * 100) : 0; }
  function colorFor(field, value) {
    if (value === unclearValue) return colors.grey;
    if (field === "sentiment_type") {
      if (value === "success") return colors.positive;
      if (value === "neutral") return colors.neutral;
      if (value === "complaint") return colors.complaint;
      return colors.bar;
    }
    if (field === "stuck_step") {
      if (value === "settled_smoothly") return colors.positive;
      return colors.complaint;
    }
    if (field === "settle_method") {
      if (value === "in_app") return colors.positive;
      if (value === "not_settled") return colors.complaint;
      if (value === "not_mentioned") return colors.neutral;
      return colors.bar;
    }
    if (value === "unknown") return colors.neutral;
    return colors.bar;
  }
  function orderOf(field, c) {
    return Object.keys(valueLabels[field] || {}).concat(
      Object.keys(c).filter(function (k) { return !(valueLabels[field] && valueLabels[field][k]); })
    ).sort(function (a, b) { return Number(a === unclearValue) - Number(b === unclearValue); });
  }
  function orderedRows(list, field, total) {
    var hide = hideUnclearBtn.getAttribute("aria-checked") === "true";
    var c = counts(list, field);
    return orderOf(field, c).filter(function (k) { return c[k] && !(hide && k === unclearValue); }).map(function (k) {
      return {
        value: k,
        label: label(field, k),
        count: c[k],
        percent: pct(c[k], total),
        color: colorFor(field, k)
      };
    });
  }
  function clearCount(list, field) {
    return list.filter(function (p) { return p[field] !== unclearValue; }).length;
  }
  function dot(color) {
    var s = document.createElement("span");
    s.className = "legend-dot";
    s.style.background = color;
    s.setAttribute("aria-hidden", "true");
    return s;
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
      if (v === unclearValue) fill.style.background = colors.grey;
      track.appendChild(fill);
      row.appendChild(lab);
      row.appendChild(cnt);
      row.appendChild(track);
      el.appendChild(row);
    });
  }
  function renderChartBars(el, rows, total) {
    el.textContent = "";
    if (!total) {
      var empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = "No posts in this selection.";
      el.appendChild(empty);
      return;
    }
    rows.forEach(function (r) {
      var row = document.createElement("div");
      row.className = "bar-row";
      var lab = document.createElement("span");
      lab.className = "bar-label";
      lab.appendChild(dot(r.color));
      lab.appendChild(document.createTextNode(" " + r.label));
      var cnt = document.createElement("span");
      cnt.className = "bar-count";
      cnt.textContent = r.count + " · " + r.percent + "%";
      var track = document.createElement("div");
      track.className = "bar-track";
      var fill = document.createElement("div");
      fill.className = "bar-fill";
      fill.style.width = (r.count / total * 100) + "%";
      fill.style.background = r.color;
      track.appendChild(fill);
      row.appendChild(lab);
      row.appendChild(cnt);
      row.appendChild(track);
      el.appendChild(row);
    });
  }
  function renderDonut(el, rows, total) {
    el.textContent = "";
    var wrap = document.createElement("div");
    wrap.className = "donut-wrap";
    var chart = document.createElement("div");
    chart.className = "donut-chart";
    chart.setAttribute("role", "img");
    chart.setAttribute("aria-label", "Mood: " + (total ? total + " posts" : "no posts"));
    var stops = [], acc = 0;
    rows.forEach(function (r) {
      var start = total ? acc / total * 100 : 0;
      acc += r.count;
      var end = total ? acc / total * 100 : 0;
      stops.push(r.color + " " + start.toFixed(2) + "% " + end.toFixed(2) + "%");
    });
    chart.style.background = stops.length ? "conic-gradient(" + stops.join(",") + ")" : "var(--track)";
    var hole = document.createElement("div");
    hole.className = "donut-hole";
    var totalEl = document.createElement("span");
    totalEl.className = "donut-total";
    totalEl.textContent = total;
    var caption = document.createElement("span");
    caption.className = "donut-caption";
    caption.textContent = "posts";
    hole.appendChild(totalEl); hole.appendChild(caption); chart.appendChild(hole);
    wrap.appendChild(chart);
    var legend = document.createElement("ul");
    legend.className = "donut-legend";
    if (!rows.length) {
      var li = document.createElement("li");
      li.className = "empty";
      li.textContent = "No posts in this selection.";
      legend.appendChild(li);
    }
    rows.forEach(function (r) {
      var item = document.createElement("li");
      item.appendChild(dot(r.color));
      item.appendChild(document.createTextNode(r.label));
      var strong = document.createElement("strong");
      strong.textContent = r.count + " · " + r.percent + "%";
      item.appendChild(strong);
      legend.appendChild(item);
    });
    wrap.appendChild(legend);
    el.appendChild(wrap);
  }
  function renderKpis(list) {
    var el = document.getElementById("kpis");
    el.textContent = "";
    var items = [
      ["Posts analyzed", list.length, kpiHelpers.posts],
      ["Positive posts", list.filter(function (p) { return p.sentiment_type === "success"; }).length, kpiHelpers.positive],
      ["Complaints", list.filter(function (p) { return p.sentiment_type === "complaint"; }).length, kpiHelpers.complaints],
      ["Settled smoothly", list.filter(function (p) { return p.stuck_step === "settled_smoothly"; }).length, kpiHelpers.settled],
      ["Needs people mention", list.filter(function (p) { return p.unmet_need && p.unmet_need.trim(); }).length, kpiHelpers.needs]
    ];
    items.forEach(function (k) {
      var card = document.createElement("div");
      card.className = "card kpi-card";
      var lab = document.createElement("div");
      lab.className = "kpi-label";
      lab.textContent = k[0];
      var val = document.createElement("div");
      val.className = "kpi-value";
      val.appendChild(document.createTextNode(k[1] + " "));
      var p = document.createElement("span");
      p.className = "kpi-pct";
      p.textContent = pct(k[1], list.length) + "%";
      val.appendChild(p);
      var help = document.createElement("p");
      help.className = "kpi-help";
      help.textContent = k[2];
      card.appendChild(lab); card.appendChild(val); card.appendChild(help);
      el.appendChild(card);
    });
  }
  function renderTables(rowsByField) {
    chartFields.forEach(function (c) {
      var body = document.getElementById("table-" + c.field);
      body.textContent = "";
      var rows = rowsByField[c.field];
      if (!rows.length) {
        var tr = document.createElement("tr");
        var td = document.createElement("td");
        td.colSpan = 3;
        td.className = "empty";
        td.textContent = "No posts in this selection.";
        tr.appendChild(td); body.appendChild(tr);
        return;
      }
      rows.forEach(function (r) {
        var tr = document.createElement("tr");
        var c1 = document.createElement("td");
        c1.className = "dot-cell";
        c1.appendChild(dot(r.color));
        c1.appendChild(document.createTextNode(" " + r.label));
        var c2 = document.createElement("td");
        c2.textContent = r.count;
        var c3 = document.createElement("td");
        c3.textContent = r.percent + "%";
        tr.appendChild(c1); tr.appendChild(c2); tr.appendChild(c3);
        body.appendChild(tr);
      });
    });
  }
  function renderExplorer(list) {
    var body = document.getElementById("explorer-body");
    body.textContent = "";
    document.getElementById("matches").textContent = list.length + " matches";
    if (!list.length) {
      var tr = document.createElement("tr");
      var td = document.createElement("td");
      td.colSpan = 6;
      td.className = "empty";
      td.textContent = "No posts match these filters.";
      tr.appendChild(td); body.appendChild(tr);
      return;
    }
    list.forEach(function (p) {
      var tr = document.createElement("tr");
      var cells = [
        p.id,
        null,
        label("group_type", p.group_type),
        label("stuck_step", p.stuck_step),
        p.unmet_need && p.unmet_need.trim() ? p.unmet_need : "—",
        p.what_was_said && p.what_was_said.trim() ? p.what_was_said : "—"
      ];
      cells.forEach(function (cell, i) {
        var td = document.createElement("td");
        if (i === 1) {
          td.className = "dot-cell";
          td.appendChild(dot(colorFor("sentiment_type", p.sentiment_type)));
          td.appendChild(document.createTextNode(" " + label("sentiment_type", p.sentiment_type)));
        } else {
          td.textContent = cell;
        }
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
  }
  function rank(list) {
    var c = counts(list, "stuck_step");
    var blocked = Object.keys(c).filter(function (k) { return k !== "settled_smoothly" && k !== unclearValue; });
    var total = blocked.reduce(function (s, k) { return s + c[k]; }, 0);
    if (!total) return { top: null, total: 0, ranked: [] };
    var ranked = blocked.map(function (step) {
      var share = (c[step] / total) * 100;
      var w = influence[step] == null ? 3 : influence[step];
      return { step: step, count: c[step], share: share, influence: w, score: share * w };
    }).sort(function (a, b) { return b.score - a.score; });
    return { top: ranked[0], total: total, ranked: ranked };
  }
  function needGroups(list) {
    var needPosts = list.filter(function (p) { return p.unmet_need && p.unmet_need.trim(); });
    var byId = {};
    needPosts.forEach(function (p) { byId[p.id] = p; });
    var assigned = {};
    var groups = themes.map(function (t) {
      var members = (t.ids || []).map(function (id) { return byId[id]; }).filter(function (p) {
        if (!p) return false;
        assigned[p.id] = true;
        return true;
      });
      return { name: t.name, description: t.description, members: members };
    }).filter(function (g) { return g.members.length > 0; });
    var other = needPosts.filter(function (p) { return !assigned[p.id]; });
    if (other.length) {
      groups.push({ name: "Other", description: "Needs that did not fit another theme.", members: other });
    }
    return groups;
  }
  function renderThemes(list) {
    var section = document.getElementById("themes");
    var container = document.getElementById("themes-list");
    container.textContent = "";
    var needTotal = list.filter(function (p) { return p.unmet_need && p.unmet_need.trim(); }).length;
    var ranked = themes.map(function (t) {
      var byId = {};
      list.forEach(function (p) { byId[p.id] = p; });
      var members = (t.ids || []).map(function (id) { return byId[id]; }).filter(function (p) { return p && p.unmet_need && p.unmet_need.trim(); });
      var example = members.length ? (members[0].unmet_need || "") : "";
      return { name: t.name, description: t.description, count: members.length, example: example };
    }).filter(function (t) { return t.count > 0; }).sort(function (a, b) { return b.count - a.count; }).slice(0, 6);
    if (!needTotal || !ranked.length) { section.hidden = true; return; }
    section.hidden = false;
    ranked.forEach(function (t) {
      var row = document.createElement("div");
      row.className = "theme-row";
      var head = document.createElement("div");
      head.className = "theme-head";
      var name = document.createElement("h3");
      name.textContent = t.name;
      var cnt = document.createElement("span");
      cnt.className = "bar-count";
      cnt.textContent = t.count + " of " + needTotal + " posts";
      head.appendChild(name); head.appendChild(cnt); row.appendChild(head);
      var desc = document.createElement("div");
      desc.className = "theme-description";
      desc.textContent = t.description;
      row.appendChild(desc);
      var track = document.createElement("div");
      track.className = "bar-track";
      var fill = document.createElement("div");
      fill.className = "bar-fill";
      fill.style.width = (t.count / needTotal * 100) + "%";
      track.appendChild(fill);
      row.appendChild(track);
      if (t.example) {
        var ex = document.createElement("div");
        ex.className = "theme-example";
        ex.textContent = "“" + t.example + "”";
        row.appendChild(ex);
      }
      container.appendChild(row);
    });
  }
  function renderNeeds(list) {
    var container = document.getElementById("needs-list");
    container.textContent = "";
    var groups = needGroups(list);
    var needTotal = list.filter(function (p) { return p.unmet_need && p.unmet_need.trim(); }).length;
    document.getElementById("needs-count").textContent = needTotal + " posts with an unmet need";
    if (!groups.length) {
      var empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = "No unmet needs mentioned in this selection.";
      container.appendChild(empty);
      return;
    }
    groups.forEach(function (g) {
      var row = document.createElement("div");
      row.className = "theme-row";
      var head = document.createElement("div");
      head.className = "theme-head";
      var name = document.createElement("h3");
      name.textContent = g.name;
      var cnt = document.createElement("span");
      cnt.className = "bar-count";
      cnt.textContent = g.members.length + " posts";
      head.appendChild(name); head.appendChild(cnt); row.appendChild(head);
      if (g.description) {
        var desc = document.createElement("div");
        desc.className = "theme-description";
        desc.textContent = g.description;
        row.appendChild(desc);
      }
      var ul = document.createElement("ul");
      ul.className = "needs-list";
      g.members.forEach(function (p) {
        var li = document.createElement("li");
        var id = document.createElement("span");
        id.className = "quote-id";
        id.textContent = p.id + ": ";
        li.appendChild(id);
        li.appendChild(document.createTextNode(p.unmet_need));
        ul.appendChild(li);
      });
      row.appendChild(ul);
      container.appendChild(row);
    });
  }
  function csvCell(v) {
    var s = String(v == null ? "" : v);
    return /[",\\n\\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function downloadCsv(name, rows) {
    var csv = rows.map(function (r) { return r.map(csvCell).join(","); }).join("\\n");
    var blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  }
  function render() {
    var list = posts.filter(function (p) {
      return filters.every(function (f) {
        var v = sels[f.id].value;
        return !v || p[f.field] === v;
      });
    });
    renderKpis(list);
    document.getElementById("clear-filters").disabled = filters.every(function (f) { return !sels[f.id].value; });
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
    var hide = hideUnclearBtn.getAttribute("aria-checked") === "true";
    var rowsByField = {};
    chartFields.forEach(function (c) {
      var clear = clearCount(list, c.field);
      var total = hide ? clear : list.length;
      var rows = orderedRows(list, c.field, total);
      rowsByField[c.field] = rows;
      var el = document.getElementById("chart-" + c.field);
      if (c.kind === "donut") renderDonut(el, rows, total);
      else renderChartBars(el, rows, total);
      document.getElementById("clear-" + c.field).textContent =
        clear + " of " + list.length + " posts have a clear label";
    });
    renderTables(rowsByField);
    renderExplorer(list);
    renderThemes(list);
    renderNeeds(list);

    var detailBars = [
      ["detail-expected", "expectation"],
      ["detail-time", "time_to_settle"],
      ["detail-role", "role"],
      ["detail-trust", "trust_signal"],
      ["detail-awkward", "awkwardness"]
    ];
    detailBars.forEach(function (pair) {
      renderBars(document.getElementById(pair[0]), barEntries(pair[1], counts(list, pair[1])), pair[1], list.length);
    });
    var notesEl = document.getElementById("detail-notes");
    notesEl.textContent = "";
    list.filter(function (p) { return p.what_was_said && p.what_was_said.trim(); }).slice(0, 5).forEach(function (p) {
      var li = document.createElement("li");
      li.textContent = "“" + p.what_was_said + "”";
      notesEl.appendChild(li);
    });
    notesEl.hidden = notesEl.children.length === 0;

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
  function barEntries(field, c) {
    return orderOf(field, c).map(function (k) { return [k, c[k] || 0]; });
  }
  filters.forEach(function (f) { sels[f.id].addEventListener("change", render); });
  hideUnclearBtn.addEventListener("click", function () {
    hideUnclearBtn.setAttribute("aria-checked", hideUnclearBtn.getAttribute("aria-checked") === "true" ? "false" : "true");
    render();
  });
  document.getElementById("clear-filters").addEventListener("click", function () {
    filters.forEach(function (f) { sels[f.id].value = ""; });
    render();
  });
  document.getElementById("download-table").addEventListener("click", function () {
    var list = posts.filter(function (p) {
      return filters.every(function (f) { return !sels[f.id].value || p[f.field] === sels[f.id].value; });
    });
    downloadCsv("explorer-table.csv", [["id", "mood", "group", "stuck_step", "unmet_need", "what_was_said"]].concat(
      list.map(function (p) {
        return [p.id, label("sentiment_type", p.sentiment_type), label("group_type", p.group_type),
          label("stuck_step", p.stuck_step), p.unmet_need || "", p.what_was_said || ""];
      })
    ));
  });
  document.getElementById("download-needs").addEventListener("click", function () {
    var list = posts.filter(function (p) {
      return filters.every(function (f) { return !sels[f.id].value || p[f.field] === sels[f.id].value; });
    });
    downloadCsv("needs-people-mention.csv", [["theme", "id", "unmet_need", "what_was_said"]].concat(
      needGroups(list).reduce(function (acc, g) {
        return acc.concat(g.members.map(function (p) {
          return [g.name, p.id, p.unmet_need || "", p.what_was_said || ""];
        }));
      }, [])
    ));
  });
  render();
})();
</script>
</body>
</html>`;
}
