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

type FilterField = "group_type" | "sentiment_type" | "group_size" | "amount_band";

function optionsFor(field: FilterField, labels: Record<string, Record<string, string>>): string {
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
    hasDemoPosts: input.hasDemoPosts,
    date: input.date,
  };

  const count = input.posts.length;
  const cautions = [
    "Public posts over-represent complaints, and quick settlements are rarely posted. Read this as a pattern, not a measurement.",
    ...(count < 30 ? ["Early read: fewer than 30 posts."] : []),
    ...(input.hasDemoPosts ? ["Includes made-up demo posts, not real evidence."] : []),
  ].map((c) => `<p>${esc(c)}</p>`).join("");

  const filters: { id: string; field: FilterField; label: string }[] = [
    { id: "group-type", field: "group_type", label: fieldLabels.group_type },
    { id: "post-type", field: "sentiment_type", label: fieldLabels.sentiment_type },
    { id: "group-size", field: "group_size", label: fieldLabels.group_size },
    { id: "amount", field: "amount_band", label: fieldLabels.amount_band },
  ];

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
.filters { display: flex; flex-wrap: wrap; gap: 10px 12px; align-items: end; margin-bottom: 12px; }
.filter { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--secondary); flex: 1 1 160px; min-width: 0; }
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
.theme-row { padding: 10px 0; border-top: 1px solid var(--line); }
.theme-row:first-child { border-top: 0; padding-top: 0; }
.theme-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 12px; }
.theme-description { color: var(--secondary); font-size: 13px; margin: 2px 0 6px; }
.theme-example { color: var(--secondary); font-size: 12px; font-style: italic; margin-top: 4px; }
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
  .charts, .detail-grid { grid-template-columns: minmax(0, 1fr); }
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
  .filters { display: none; }
  .charts { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
  .bar-row { margin-bottom: 3px; font-size: 8px; }
  .bar-track { height: 5px; }
  .theme-row { padding: 4px 0; }
  .theme-description, .theme-example { font-size: 8px; margin: 1px 0 3px; }
  .quotes li, .notes { font-size: 8px; }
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
  <div class="card">
    <h2>Where to focus first</h2>
    <p class="answer-reason" id="answer-reason"></p>
    <p class="answer-line" id="answer-line"></p>
  </div>
  <div class="filters" aria-label="Filter results">
    ${filters.map((f) => `<label class="filter" for="${f.id}">${esc(f.label)}
      <select id="${f.id}">${optionsFor(f.field, valueLabels)}</select>
    </label>`).join("\n    ")}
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
  <section class="card" id="themes" hidden>
    <h2>What people wish existed</h2>
    <div id="themes-list"></div>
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
  var filters = ["group-type", "post-type", "group-size", "amount"];
  var fieldOf = {
    "group-type": "group_type",
    "post-type": "sentiment_type",
    "group-size": "group_size",
    "amount": "amount_band"
  };
  var sels = {};
  filters.forEach(function (id) { sels[id] = document.getElementById(id); });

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
  function barEntries(field, c) {
    return orderOf(field, c).map(function (k) { return [k, c[k] || 0]; });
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
  function renderThemes(list) {
    var section = document.getElementById("themes");
    var container = document.getElementById("themes-list");
    container.textContent = "";
    var byId = {};
    list.forEach(function (p) { byId[p.id] = p; });
    var needTotal = list.filter(function (p) { return p.unmet_need && p.unmet_need.trim(); }).length;
    var ranked = themes.map(function (t) {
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
  function render() {
    var list = posts.filter(function (p) {
      return filters.every(function (id) {
        var v = sels[id].value;
        return !v || p[fieldOf[id]] === v;
      });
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
    renderBars(document.getElementById("chart-paid"), barEntries("settle_method", counts(list, "settle_method")), "settle_method", list.length);
    renderBars(document.getElementById("chart-posted"), barEntries("sentiment_type", counts(list, "sentiment_type")), "sentiment_type", list.length);
    renderThemes(list);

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
    if (!notesEl.children.length) {
      notesEl.hidden = true;
    } else {
      notesEl.hidden = false;
    }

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
  filters.forEach(function (id) { sels[id].addEventListener("change", render); });
  render();
})();
</script>
</body>
</html>`;
}
