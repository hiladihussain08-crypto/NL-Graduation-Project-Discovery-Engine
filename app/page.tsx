"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FIELDS, FIELD_KEYS, FieldKey, getField, labelFor } from "@/lib/codebook";
import {
  CAUTION_LINE,
  CHART_FIELDS,
  DASH_COLORS,
  EXPLORER_FILTERS,
  HIDE_UNCLEAR_LABEL,
  KPI_HELPERS,
  UNCLEAR_VALUE,
  colorFor,
  countRows,
  pct,
  CountRow,
} from "@/lib/analytics";
import { Item, Tagged, agreement, countBy, crosstab, effective, needsALook, rankOpportunities } from "@/lib/analyze";
import { parseCSV, toCSV } from "@/lib/csv";
import { buildDashboardHtml, DashboardPost } from "@/lib/dashboardHtml";
import { SAMPLE_POSTS } from "@/lib/sample";

const BATCH = 6;
const MAX_ITEMS = 120;
const GOLD_FIELDS: FieldKey[] = ["sentiment_type", "group_type", "stuck_step", "settle_method"];
const DEFAULT_INFLUENCE: Record<string, number> = {
  added_late: 5,
  unseen: 5,
  paid_not_recorded: 5,
  amount_disputed: 3,
  intent_delay: 1,
  payment_friction: 1,
};
type Theme = "dark" | "light";
type Screen = "home" | "findings" | "review" | "validate" | "share";
type AddMode = "paste" | "csv";
type NeedTheme = { name: string; description: string; ids: string[] };

function download(name: string, content: string, type = "text/csv;charset=utf-8") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function TextLink({ onClick, children, className = "" }: { onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <a
      href="#"
      className={`text-link ${className}`.trim()}
      onClick={(e) => {
        e.preventDefault();
        onClick();
      }}
    >
      {children}
    </a>
  );
}

function Bars({ counts, field }: { counts: Record<string, number>; field: FieldKey }) {
  const total = Object.values(counts).reduce((s, n) => s + n, 0) || 1;
  const entries = Object.entries(counts).sort(
    (a, b) => Number(a[0] === UNCLEAR_VALUE) - Number(b[0] === UNCLEAR_VALUE) || b[1] - a[1],
  );
  return (
    <div>
      {entries.map(([v, n]) => (
        <div className="bar-row" key={v}>
          <span className="bar-label">{labelFor(field, v)}</span>
          <div className="bar-track" role="presentation">
            <div
              className="bar-fill"
              style={{ width: `${(n / total) * 100}%`, background: v === UNCLEAR_VALUE ? DASH_COLORS.grey : undefined }}
            />
          </div>
          <span className="bar-count">{n} of {total}</span>
        </div>
      ))}
    </div>
  );
}

function MoodDonut({ rows, total }: { rows: CountRow[]; total: number }) {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className="donut-wrap">
      <svg className="donut" viewBox="0 0 140 140" role="img" aria-label="Mood breakdown">
        <circle cx="70" cy="70" r={radius} fill="none" stroke="var(--track)" strokeWidth="20" />
        {rows.map((r) => {
          const dash = total ? (r.count / total) * circumference : 0;
          const el = (
            <circle
              key={r.value}
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke={r.color}
              strokeWidth="20"
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 70 70)"
            />
          );
          offset += dash;
          return el;
        })}
        <text x="70" y="67" textAnchor="middle" className="donut-total">{total}</text>
        <text x="70" y="84" textAnchor="middle" className="donut-caption">posts</text>
      </svg>
      <ul className="donut-legend">
        {rows.length === 0 ? (
          <li className="muted small">No posts in this selection.</li>
        ) : (
          rows.map((r) => (
            <li key={r.value}>
              <span className="legend-dot" style={{ background: r.color }} aria-hidden="true" />
              <span>{r.label}</span>
              <strong>{r.count} · {r.percent}%</strong>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}

function ChartBars({ rows, total }: { rows: CountRow[]; total: number }) {
  if (!total) return <p className="muted small">No posts in this selection.</p>;
  return (
    <div>
      {rows.map((r) => (
        <div className="bar-row chart-bar-row" key={r.value}>
          <span className="bar-label">{r.label}</span>
          <div className="bar-track" role="presentation">
            <div className="bar-fill" style={{ width: `${(r.count / total) * 100}%`, background: r.color }} />
          </div>
          <span className="bar-count">{r.count} · {r.percent}%</span>
        </div>
      ))}
    </div>
  );
}

function SegmentedHelp({ step, value, onChange }: { step: string; value: number; onChange: (v: number) => void }) {
  const options: [number, string][] = [
    [1, "Not really"],
    [3, "Somewhat"],
    [5, "Yes"],
  ];
  return (
    <fieldset className="segmented">
      <legend>Can the app help?</legend>
      <div className="segmented-options">
        {options.map(([v, label]) => (
          <label className="segment" key={v}>
            <input
              type="radio"
              name={`help-${step}`}
              value={v}
              checked={value === v}
              onChange={() => onChange(v)}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default function Home() {
  const [screen, setScreen] = useState<Screen>("home");
  const [modalOpen, setModalOpen] = useState(false);
  const [addMode, setAddMode] = useState<AddMode>("paste");
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [raw, setRaw] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [tagged, setTagged] = useState<Tagged[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [influence, setInfluence] = useState<Record<string, number>>(DEFAULT_INFLUENCE);
  const [xRow, setXRow] = useState<FieldKey>("group_type");
  const [showAllReview, setShowAllReview] = useState(false);
  const [needThemes, setNeedThemes] = useState<NeedTheme[]>([]);
  const [needThemesError, setNeedThemesError] = useState("");
  const [theme, setTheme] = useState<Theme>("dark");
  const [explorer, setExplorer] = useState<Record<string, string>>(() =>
    Object.fromEntries(EXPLORER_FILTERS.map((f) => [f.id, ""])),
  );
  const [hideUnclear, setHideUnclear] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem("theme");
    } catch {
      // Storage may be unavailable; keep the dark default.
    }
    const choice: Theme = saved === "light" ? "light" : "dark";
    setTheme(choice);
    if (choice === "light") document.documentElement.dataset.theme = "light";
    else delete document.documentElement.dataset.theme;
  }, []);

  function toggleTheme() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    if (next === "light") document.documentElement.dataset.theme = "light";
    else delete document.documentElement.dataset.theme;
    try {
      localStorage.setItem("theme", next);
    } catch {
      // Ignore storage errors and still apply the choice for this visit.
    }
  }

  // Focus trap, Escape to close, and focus restore for the Add posts dialog.
  useEffect(() => {
    if (!modalOpen) return;
    const previous = openerRef.current ?? (document.activeElement as HTMLElement | null);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function focusable(): HTMLElement[] {
      const dialog = dialogRef.current;
      if (!dialog) return [];
      return Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), summary, [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.getClientRects().length > 0);
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setModalOpen(false);
        return;
      }
      if (e.key !== "Tab") return;
      const els = focusable();
      if (els.length === 0) {
        e.preventDefault();
        return;
      }
      const first = els[0];
      const last = els[els.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !dialogRef.current?.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !dialogRef.current?.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      previous?.focus?.();
    };
  }, [modalOpen]);

  useEffect(() => {
    if (!modalOpen) return;
    const target = dialogRef.current?.querySelector<HTMLElement>("[data-autofocus]");
    target?.focus();
  }, [modalOpen, addMode]);

  const done = useMemo(() => tagged.filter((t) => !t.error), [tagged]);
  const failed = useMemo(() => tagged.filter((t) => t.error), [tagged]);
  const remainingUntagged = useMemo(
    () => items.filter((it) => !tagged.some((t) => t.id === it.id && !t.error)),
    [items, tagged],
  );
  const hasPartialTag = tagged.length > 0 && remainingUntagged.length > 0;

  function openModal(opener?: HTMLElement | null) {
    openerRef.current = opener ?? (document.activeElement as HTMLElement | null);
    setError("");
    setModalOpen(true);
  }

  function loadText() {
    const lines = raw
      .split(/\n\s*\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, MAX_ITEMS);
    setItems(lines.map((text, i) => ({ id: `p${i + 1}`, source: "Pasted", text })));
    setTagged([]);
    setNeedThemes([]);
    setNeedThemesError("");
    setError("");
  }

  function loadSample() {
    setItems(SAMPLE_POSTS.map((p, i) => ({ id: `demo${i + 1}`, source: p.source, text: p.text })));
    setTagged([]);
    setNeedThemes([]);
    setNeedThemesError("");
    setError("");
  }

  async function loadCSV(file: File) {
    setError("");
    const rows = parseCSV(await file.text());
    if (rows.length < 2) return setError("CSV needs a header row and at least one data row.");
    const head = rows[0].map((h) => h.trim().toLowerCase());
    const ti = head.indexOf("text");
    if (ti === -1) return setError('CSV needs a "text" column. Optional columns: id, source, plus gold_<field> columns.');
    const ii = head.indexOf("id");
    const si = head.indexOf("source");
    const out: Item[] = rows.slice(1, MAX_ITEMS + 1).map((r, i) => {
      const gold: Partial<Record<FieldKey, string>> = {};
      for (const k of FIELD_KEYS) {
        const gi = head.indexOf(`gold_${k}`);
        if (gi !== -1 && r[gi]?.trim()) gold[k] = r[gi].trim();
      }
      return {
        id: (ii !== -1 && r[ii]?.trim()) || `r${i + 1}`,
        source: (si !== -1 && r[si]?.trim()) || "CSV",
        text: r[ti] ?? "",
        gold: Object.keys(gold).length ? gold : undefined,
      };
    });
    setItems(out.filter((x) => x.text.trim()));
    setTagged([]);
    setNeedThemes([]);
    setNeedThemesError("");
    if (rows.length - 1 > MAX_ITEMS) setError(`Only the first ${MAX_ITEMS} rows were loaded.`);
  }

  async function handleAdd() {
    if (addMode === "paste") {
      loadText();
    } else if (csvFile) {
      await loadCSV(csvFile);
    }
    setModalOpen(false);
  }

  function startOver() {
    setItems([]);
    setTagged([]);
    setRaw("");
    setCsvFile(null);
    setError("");
    setProgress("");
    setNeedThemes([]);
    setNeedThemesError("");
    setModalOpen(false);
    setScreen("home");
  }

  async function groupNeeds(taggedItems: Tagged[]) {
    const needs = taggedItems
      .filter((t) => !t.error && t.notes?.unmet_need?.trim())
      .map((t) => ({ id: t.id, need: t.notes.unmet_need.trim() }));
    if (needs.length < 5) {
      setNeedThemes([]);
      setNeedThemesError("");
      return;
    }
    setProgress("Grouping needs…");
    try {
      const res = await fetch("/api/themes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: needs }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not group needs");
      setNeedThemes(Array.isArray(data.themes) ? data.themes : []);
      setNeedThemesError("");
    } catch {
      setNeedThemes([]);
      setNeedThemesError("Could not group needs.");
    }
  }

  async function runTagging(opts?: { onlyRemaining?: boolean }) {
    const onlyRemaining = opts?.onlyRemaining ?? false;
    const queue = onlyRemaining ? items.filter((it) => !tagged.some((t) => t.id === it.id && !t.error)) : items;
    setBusy(true);
    setError("");
    if (!onlyRemaining) {
      setNeedThemes([]);
      setNeedThemesError("");
    }
    const results: Tagged[] = onlyRemaining ? tagged.filter((t) => !t.error) : [];
    try {
      for (let i = 0; i < queue.length; i += BATCH) {
        const batch = queue.slice(i, i + BATCH);
        const doneCount = results.length + Math.min(i + BATCH, queue.length);
        setProgress(`Tagging ${doneCount} of ${items.length}...`);
        let res: Response;
        let data: any;
        for (let attempt = 0; ; attempt++) {
          res = await fetch("/api/tag", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ items: batch.map((b) => ({ id: b.id, text: b.text })) }),
          });
          data = await res.json();
          if (res.status !== 429 || attempt >= 3) break;
          setProgress(`Free-tier limit reached, waiting 20s then retrying (${doneCount} of ${items.length})...`);
          await new Promise((r) => setTimeout(r, 20000));
        }
        if (!res.ok) throw new Error(data.error ?? "Request failed");
        for (const b of batch) {
          const r = (data.results as any[]).find((x) => x.id === b.id);
          if (!r || r.error) {
            results.push({ ...b, tags: {} as Tagged["tags"], notes: { what_was_said: "", unmet_need: "" }, reason: "", quote: "", confidence: "low", fixed: [], error: r?.error ?? "No result" });
          } else {
            results.push({ ...b, tags: r.tags, notes: r.notes ?? { what_was_said: "", unmet_need: "" }, reason: r.reason, quote: r.quote, confidence: r.confidence, fixed: r.fixed ?? [] });
          }
        }
        setTagged([...results]);
      }
      await groupNeeds(results.filter((t) => !t.error));
      setScreen("findings");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setTagged([...results]);
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  async function retryGrouping() {
    setBusy(true);
    setError("");
    try {
      await groupNeeds(done);
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  function override(id: string, key: FieldKey, value: string) {
    setTagged((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const overrides = { ...(t.overrides ?? {}) };
        if (value === t.tags[key]) delete overrides[key];
        else overrides[key] = value;
        return { ...t, overrides };
      })
    );
  }

  function setNote(id: string, note: string) {
    setTagged((prev) => prev.map((t) => (t.id === id ? { ...t, correctionNote: note } : t)));
  }

  function setGold(id: string, key: FieldKey, value: string) {
    setItems((prev) => prev.map((t) => (t.id === id ? { ...t, gold: { ...(t.gold ?? {}), [key]: value || undefined } } : t)));
    setTagged((prev) => prev.map((t) => (t.id === id ? { ...t, gold: { ...(t.gold ?? {}), [key]: value || undefined } } : t)));
  }

  const agree = useMemo(() => agreement(done, GOLD_FIELDS), [done]);
  const goldCount = done.filter((t) => t.gold && Object.keys(t.gold).length).length;
  const corrected = done.filter((t) => t.overrides && Object.keys(t.overrides).length);
  const lowConf = done.filter((t) => t.confidence === "low").length;
  const needsReview = useMemo(() => tagged.filter(needsALook), [tagged]);
  const reviewItems = showAllReview || needsReview.length === 0 ? tagged : needsReview;
  const filtered = useMemo(
    () =>
      done.filter((t) => {
        const f = effective(t);
        return EXPLORER_FILTERS.every((ef) => !explorer[ef.id] || f[ef.field] === explorer[ef.id]);
      }),
    [done, explorer],
  );
  const hasFilters = Object.values(explorer).some(Boolean);
  const opps = useMemo(() => rankOpportunities(filtered, influence), [filtered, influence]);
  const stuckTotal = opps.reduce((sum, o) => sum + o.count, 0);
  const top = opps[0];
  const kpis = [
    { label: "Posts analyzed", count: filtered.length, help: KPI_HELPERS.posts },
    {
      label: "Positive posts",
      count: filtered.filter((t) => effective(t).sentiment_type === "success").length,
      help: KPI_HELPERS.positive,
    },
    {
      label: "Complaints",
      count: filtered.filter((t) => effective(t).sentiment_type === "complaint").length,
      help: KPI_HELPERS.complaints,
    },
    {
      label: "Settled smoothly",
      count: filtered.filter((t) => effective(t).stuck_step === "settled_smoothly").length,
      help: KPI_HELPERS.settled,
    },
    {
      label: "Needs people mention",
      count: filtered.filter((t) => t.notes?.unmet_need?.trim()).length,
      help: KPI_HELPERS.needs,
    },
  ];
  const charts = CHART_FIELDS.map((c) => ({
    ...c,
    ...countRows(filtered, c.field, (t) => effective(t)[c.field], hideUnclear),
  }));
  const needItems = useMemo(() => filtered.filter((t) => t.notes?.unmet_need?.trim()), [filtered]);
  const needThemesRanked = useMemo(() => {
    const byId = new Map(filtered.map((t) => [t.id, t]));
    return needThemes
      .map((th) => {
        const members = th.ids.map((id) => byId.get(id)).filter((t): t is Tagged => !!t && !!t.notes?.unmet_need?.trim());
        const example = members.find((t) => t.notes?.unmet_need?.trim())?.notes.unmet_need ?? "";
        return { ...th, count: members.length, example, members };
      })
      .filter((t) => t.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [needThemes, filtered]);
  // Every post with an unmet need appears under its theme; leftovers go under "Other".
  const groupedNeeds = useMemo(() => {
    const assigned = new Set<string>();
    const groups = needThemesRanked.map((th) => {
      th.members.forEach((m) => assigned.add(m.id));
      return { name: th.name, description: th.description, members: th.members };
    });
    const other = needItems.filter((t) => !assigned.has(t.id));
    if (other.length) {
      groups.push({ name: "Other", description: "Needs that did not fit another theme.", members: other });
    }
    return groups;
  }, [needThemesRanked, needItems]);
  const sentimentCounts = countBy(filtered, "sentiment_type");
  const sentimentTotal = Object.values(sentimentCounts).reduce((a, b) => a + b, 0);
  const sentimentOrder: { value: string; label: string; status: "error" | "warning" | "success" }[] = [
    { value: "complaint", label: labelFor("sentiment_type", "complaint"), status: "error" },
    { value: "neutral", label: labelFor("sentiment_type", "neutral"), status: "warning" },
    { value: "success", label: labelFor("sentiment_type", "success"), status: "success" },
  ];

  function clearFilters() {
    setExplorer(Object.fromEntries(EXPLORER_FILTERS.map((f) => [f.id, ""])));
  }

  function exportFilteredTable() {
    const head = ["id", "mood", "group", "stuck_step", "unmet_need", "what_was_said"];
    const rows = filtered.map((t) => {
      const f = effective(t);
      return [
        t.id,
        labelFor("sentiment_type", f.sentiment_type),
        labelFor("group_type", f.group_type),
        labelFor("stuck_step", f.stuck_step),
        t.notes?.unmet_need ?? "",
        t.notes?.what_was_said ?? "",
      ];
    });
    download("explorer-table.csv", toCSV([head, ...rows]));
  }

  function exportNeeds() {
    const head = ["theme", "id", "unmet_need", "what_was_said"];
    const rows = groupedNeeds.flatMap((g) =>
      g.members.map((t) => [g.name, t.id, t.notes?.unmet_need ?? "", t.notes?.what_was_said ?? ""]),
    );
    download("needs-people-mention.csv", toCSV([head, ...rows]));
  }

  function exportResults() {
    const head = ["id", "source", "text", ...FIELD_KEYS.map((k) => `ai_${k}`), ...FIELD_KEYS.map((k) => `final_${k}`), "what_was_said", "unmet_need", "reason", "quote", "confidence", "correction_note"];
    const rows = tagged
      .filter((t) => !t.error)
      .map((t) => [t.id, t.source, t.text, ...FIELD_KEYS.map((k) => t.tags[k]), ...FIELD_KEYS.map((k) => effective(t)[k]), t.notes?.what_was_said ?? "", t.notes?.unmet_need ?? "", t.reason, t.quote, t.confidence, t.correctionNote ?? ""]);
    download("tagged-results.csv", toCSV([head, ...rows]));
  }

  function exportDashboard() {
    const posts: DashboardPost[] = done.map((t) => {
      const f = effective(t);
      return {
        id: t.id,
        group_type: f.group_type,
        sentiment_type: f.sentiment_type,
        stuck_step: f.stuck_step,
        settle_method: f.settle_method,
        trust_signal: f.trust_signal,
        awkwardness: f.awkwardness,
        amount_band: f.amount_band,
        group_size: f.group_size,
        role: f.role,
        expectation: f.expectation,
        time_to_settle: f.time_to_settle,
        what_was_said: t.notes?.what_was_said ?? "",
        unmet_need: t.notes?.unmet_need ?? "",
        quote: t.quote,
        reason: t.reason,
        confidence: t.confidence,
      };
    });
    const date = new Date().toISOString().slice(0, 10);
    const html = buildDashboardHtml({
      posts,
      themes: needThemes.map((th) => ({ name: th.name, description: th.description, ids: th.ids })),
      influence,
      hasDemoPosts: done.some((t) => /demo|synthetic/i.test(t.source)),
      date,
    });
    download(`discovery-dashboard-${date}.html`, html, "text/html;charset=utf-8");
  }

  function exportEvidence() {
    const rows: (string | number)[][] = [["section", "item", "detail"]];
    const sources: Record<string, number> = {};
    done.forEach((t) => (sources[t.source] = (sources[t.source] ?? 0) + 1));
    Object.entries(sources).forEach(([s, n]) => rows.push(["sources_and_volume", s, n]));
    rows.push(["sources_and_volume", "TOTAL tagged", done.length]);
    agree.forEach((a) => rows.push(["golden_set_agreement", a.field, `${a.matches}/${a.compared} (${a.pct.toFixed(0)}%)`]));
    agree.forEach((a) => a.mismatches.forEach((m) => rows.push(["golden_set_failure", `${a.field} on ${m.id}`, `you: ${m.gold} | AI: ${m.ai}`])));
    corrected.forEach((t) => {
      const o = t.overrides ?? {};
      Object.keys(o).forEach((k) => rows.push(["human_correction", `${t.id} ${k}`, `AI: ${t.tags[k as FieldKey]} -> you: ${o[k as FieldKey]} | why: ${t.correctionNote ?? ""}`]));
    });
    download("evidence-log-data.csv", toCSV(rows));
  }

  return (
    <div className={`page-shell${screen === "home" ? " hero-shell" : ""}`}>
      <main>
        <header className="app-header">
          <div className="brand">Shared-Expense Discovery Engine</div>
          <button
            type="button"
            role="switch"
            aria-checked={theme === "dark"}
            aria-label="Dark mode"
            className="theme-switch"
            onClick={toggleTheme}
          >
            <span className="theme-switch-label">Dark mode</span>
            <span className="theme-switch-track" aria-hidden="true">
              <span className="theme-switch-thumb">
                {theme === "dark" ? (
                  <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
                    <path d="M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9Z" fill="currentColor" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
                    <circle cx="12" cy="12" r="4" fill="currentColor" />
                    <path d="M12 2v3M12 19v3M4.22 4.22l2.12 2.12M17.66 17.66l2.12 2.12M2 12h3M19 12h3M4.22 19.78l2.12-2.12M17.66 6.34l2.12-2.12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                )}
              </span>
            </span>
          </button>
        </header>

        {error && (
          <div className="notice notice-error" role="alert">
            <span className="status-dot error" aria-hidden="true" />
            <span><strong>Could not finish:</strong> {error}</span>
          </div>
        )}

        {screen === "home" && (
          <section className="hero">
            <div className="hero-copy">
              <h1 className="hero-title">
                Friends split. Money stays owed. Here&apos;s what they&apos;re saying.
              </h1>
              <p className="hero-subtext">
                Add public posts about splitting money in India. See why balances stay open.
              </p>
              <div className="hero-actions">
                {items.length === 0 ? (
                  <>
                    <button type="button" className="btn" onClick={(e) => openModal(e.currentTarget)}>
                      Add posts
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={loadSample}>
                      Try sample posts
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => runTagging(hasPartialTag ? { onlyRemaining: true } : undefined)}
                      disabled={busy}
                    >
                      {busy
                        ? progress || "Working..."
                        : hasPartialTag
                          ? `Try again (${remainingUntagged.length} remaining)`
                          : `Analyze ${items.length} posts`}
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={(e) => openModal(e.currentTarget)} disabled={busy}>
                      Change posts
                    </button>
                    {hasPartialTag && !busy && (
                      <TextLink onClick={startOver} className="small">Start over</TextLink>
                    )}
                  </>
                )}
              </div>
              <p className="hero-caption muted">
                {items.length === 0
                  ? "12 made-up posts, no file needed. Public text only: no names, phone numbers, UPI IDs or payment details."
                  : hasPartialTag
                    ? `${done.length} of ${items.length} posts tagged. ${remainingUntagged.length} still need tagging.`
                    : `${items.length} posts ready.`}
              </p>
            </div>

            <aside className="card proof-card" aria-label="Example from demo posts, not real data">
              <p className="proof-label muted small">Example from demo posts, not real data</p>
              <h2>Where to focus first</h2>
              <p className="proof-reason">Paid but not marked settled</p>
              <p className="proof-detail">2 of 9 stuck posts. The app can help.</p>
            </aside>
          </section>
        )}

        {screen === "findings" && (
          <section className="findings">
            <div className="screen-actions">
              <button type="button" className="btn" onClick={() => setScreen("validate")}>
                Check the AI
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setShowAllReview(false);
                  setScreen("review");
                }}
              >
                Review labels
              </button>
              <TextLink onClick={startOver} className="small">Start over</TextLink>
            </div>

            <div className="row" style={{ marginBottom: 16 }}>
              <span className="chip">Based on {done.length} posts</span>
            </div>

            {done.length < 30 && (
              <div className="notice" role="status">
                <span className="status-dot warning" aria-hidden="true" />
                <span>Early read. Add more posts (aim for 100) before drawing conclusions.</span>
              </div>
            )}

            <div className="kpi-grid" aria-label="Headline numbers">
              {kpis.map((k) => (
                <div className="card kpi-card" key={k.label}>
                  <div className="kpi-label">{k.label}</div>
                  <div className="kpi-value">
                    {k.count} <span className="kpi-pct">{pct(k.count, filtered.length)}%</span>
                  </div>
                  <p className="kpi-help">{k.help}</p>
                </div>
              ))}
            </div>

            <div className="card">
              <h2>Where to focus first</h2>
              {top ? (
                <>
                  <p className="answer-reason">{labelFor("stuck_step", top.step)}</p>
                  <p className="answer-line">
                    Happens in {top.count} of {stuckTotal} stuck posts,{" "}
                    {(influence[top.step] ?? 3) === 1 ? "but the app can do little about it." : "and the app can help."}
                  </p>
                </>
              ) : (
                <p className="muted" style={{ marginTop: 16 }}>No stuck posts yet.</p>
              )}
            </div>

            <div className="filter-switch-row">
              <button
                type="button"
                id="hide-unclear"
                role="switch"
                aria-checked={hideUnclear}
                className="theme-switch filter-switch"
                onClick={() => setHideUnclear((v) => !v)}
              >
                <span className="theme-switch-track" aria-hidden="true">
                  <span className="theme-switch-thumb" />
                </span>
                <span className="filter-switch-label">{HIDE_UNCLEAR_LABEL}</span>
              </button>
            </div>

            <div className="chart-grid">
              {charts.map((c) => (
                <div className="card chart-card" key={c.field}>
                  <h2>{c.title}</h2>
                  {c.kind === "donut" ? (
                    <MoodDonut rows={c.rows} total={c.total} />
                  ) : (
                    <ChartBars rows={c.rows} total={c.total} />
                  )}
                  <p className="clear-note">{c.clearLine}</p>
                </div>
              ))}
            </div>

            <p className="caution-line">{CAUTION_LINE}</p>

            <div className="count-tables">
              {charts.map((c) => (
                <div className="card count-table-card" key={c.field}>
                  <h3>{c.title}</h3>
                  <table>
                    <thead>
                      <tr><th>Label</th><th>Count</th><th>Percent</th></tr>
                    </thead>
                    <tbody>
                      {c.rows.length === 0 ? (
                        <tr><td colSpan={3} className="muted">No posts in this selection.</td></tr>
                      ) : (
                        c.rows.map((r) => (
                          <tr key={r.value}>
                            <td>
                              <span className="legend-dot" style={{ background: r.color }} aria-hidden="true" />
                              {r.label}
                            </td>
                            <td>{r.count}</td>
                            <td>{r.percent}%</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>

            <div className="card">
              <h2>Why expenses stay unpaid</h2>
              <p className="muted" style={{ marginTop: 8 }}>
                {"Could Google Pay's app help with this? Reminders, rewards and payment changes are not allowed."}
              </p>
              <p className="muted small" style={{ marginTop: 8 }}>
                Starting guesses. Change them to match your view.
              </p>
              <p className="muted small" style={{ marginTop: 8 }}>
                Ordered by how often it happens and whether the app can help.
              </p>
              <ol className="reason-list">
                {opps.map((o, i) => {
                  const definition = getField("stuck_step").values.find((v) => v.value === o.step)?.definition ?? "";
                  const help = influence[o.step] ?? 3;
                  return (
                    <li className="reason-row" key={o.step}>
                      <div className="reason-head">
                        <h3>{labelFor("stuck_step", o.step)}</h3>
                        {i === 0 && <span className="chip chip-focus">Focus first</span>}
                      </div>
                      <p className="reason-def">{definition}</p>
                      <div className="bar-row count-bar">
                        <div className="bar-track" role="presentation">
                          <div className="bar-fill" style={{ width: `${(o.count / (stuckTotal || 1)) * 100}%` }} />
                        </div>
                        <span className="bar-count">{o.count} of {stuckTotal}</span>
                      </div>
                      <SegmentedHelp
                        step={o.step}
                        value={help}
                        onChange={(v) => setInfluence({ ...influence, [o.step]: v })}
                      />
                    </li>
                  );
                })}
              </ol>
            </div>

            {needItems.length > 0 && (
              <div className="card">
                <h2>What people wish existed</h2>
                {needThemesError && (
                  <p className="muted small" style={{ marginTop: 8 }}>
                    {needThemesError}{" "}
                    <TextLink onClick={retryGrouping}>Try grouping again</TextLink>
                  </p>
                )}
                {needThemesRanked.length === 0 ? (
                  <p className="muted" style={{ marginTop: 8 }}>
                    {busy ? "Grouping needs…" : "No grouped themes yet."}
                  </p>
                ) : (
                  <div style={{ marginTop: 8 }}>
                    {needThemesRanked.map((th) => (
                      <div className="theme-row" key={th.name}>
                        <div className="theme-head">
                          <h3>{th.name}</h3>
                          <span className="bar-count">{th.count} of {needItems.length} posts</span>
                        </div>
                        <div className="theme-description">{th.description}</div>
                        <div className="bar-row count-bar">
                          <div className="bar-track" role="presentation">
                            <div className="bar-fill" style={{ width: `${(th.count / (needItems.length || 1)) * 100}%` }} />
                          </div>
                        </div>
                        {th.example && <div className="theme-example">“{th.example}”</div>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="card">
              <div className="row-between">
                <h2>Explore posts</h2>
                <div className="row">
                  <strong id="matches">{filtered.length} matches</strong>
                  <button type="button" className="text-link" onClick={clearFilters} disabled={!hasFilters}>
                    Clear filters
                  </button>
                  <button type="button" className="text-link" onClick={exportFilteredTable}>
                    Download filtered table (CSV)
                  </button>
                </div>
              </div>
              <div className="filter-grid">
                {EXPLORER_FILTERS.map((f) => (
                  <label className="filter-field" key={f.id}>
                    {f.label}
                    <select
                      id={f.id}
                      value={explorer[f.id]}
                      onChange={(e) => setExplorer((prev) => ({ ...prev, [f.id]: e.target.value }))}
                    >
                      <option value="">All</option>
                      {getField(f.field).values.map((v) => (
                        <option key={v.value} value={v.value}>{v.label}</option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Mood</th>
                      <th>Group</th>
                      <th>Stuck step</th>
                      <th>Unmet need</th>
                      <th>What was said</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.length === 0 ? (
                      <tr><td colSpan={6} className="muted">No posts match these filters.</td></tr>
                    ) : (
                      filtered.map((t) => {
                        const f = effective(t);
                        return (
                          <tr key={t.id}>
                            <td>{t.id}</td>
                            <td className="dot-cell">
                              <span className="legend-dot" style={{ background: colorFor("sentiment_type", f.sentiment_type) }} aria-hidden="true" />
                              {labelFor("sentiment_type", f.sentiment_type)}
                            </td>
                            <td>{labelFor("group_type", f.group_type)}</td>
                            <td>{labelFor("stuck_step", f.stuck_step)}</td>
                            <td>{t.notes?.unmet_need?.trim() || "—"}</td>
                            <td>{t.notes?.what_was_said?.trim() || "—"}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card">
              <div className="row-between">
                <h2>Needs people mention</h2>
                <button type="button" className="text-link" onClick={exportNeeds}>
                  Download needs (CSV)
                </button>
              </div>
              <p className="muted small">{needItems.length} posts with an unmet need</p>
              {groupedNeeds.length === 0 ? (
                <p className="muted">No unmet needs mentioned in this selection.</p>
              ) : (
                <div>
                  {groupedNeeds.map((g) => (
                    <div className="theme-row" key={g.name}>
                      <div className="theme-head">
                        <h3>{g.name}</h3>
                        <span className="bar-count">{g.members.length} posts</span>
                      </div>
                      {g.description && <div className="theme-description">{g.description}</div>}
                      <ul className="needs-list">
                        {g.members.map((t) => (
                          <li key={t.id}>
                            <span className="muted small">{t.id}: </span>{t.notes.unmet_need}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card">
              <h2>What people posted</h2>
              <div className="stacked-bar" role="presentation">
                {sentimentOrder.map((s) => {
                  const n = sentimentCounts[s.value] ?? 0;
                  return (
                    <div
                      key={s.value}
                      className={`stacked-segment ${s.status}`}
                      style={{ width: `${(n / (sentimentTotal || 1)) * 100}%` }}
                      title={`${s.label}: ${n} of ${sentimentTotal}`}
                    />
                  );
                })}
              </div>
              <ul className="stacked-legend">
                {sentimentOrder.map((s) => (
                  <li key={s.value}>
                    <span className={`status-dot ${s.status}`} aria-hidden="true" />
                    <span>{s.label}: {sentimentCounts[s.value] ?? 0} of {sentimentTotal}</span>
                  </li>
                ))}
              </ul>
              <p className="muted">
                Most public posts are complaints. Quick, quiet settlements rarely get posted.
              </p>
            </div>

            <details className="card details-card">
              <summary>More detail</summary>
              <div className="details-body">
                <div className="details-section">
                  <h3>How people paid</h3>
                  <Bars counts={countBy(filtered, "settle_method")} field="settle_method" />
                </div>
                <div className="details-section">
                  <h3>Do they trust the balances?</h3>
                  <Bars counts={countBy(filtered, "trust_signal")} field="trust_signal" />
                </div>
                <div className="details-section">
                  <h3>Did it feel awkward?</h3>
                  <Bars counts={countBy(filtered, "awkwardness")} field="awkwardness" />
                </div>
                <div className="details-section">
                  <h3>What they expected</h3>
                  <Bars counts={countBy(filtered, "expectation")} field="expectation" />
                </div>
                <div className="details-section">
                  <h3>How long it took</h3>
                  <Bars counts={countBy(filtered, "time_to_settle")} field="time_to_settle" />
                </div>
                <div className="details-section">
                  <h3>Who posted</h3>
                  <Bars counts={countBy(filtered, "role")} field="role" />
                </div>
                <div className="details-section">
                  <h3>What people say to each other</h3>
                  <ul className="note-list">
                    {filtered.filter((t) => t.notes?.what_was_said?.trim()).slice(0, 5).map((t) => (
                      <li key={t.id}>
                        <span className="muted small">{t.id}: </span>“{t.notes.what_was_said}”
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="details-section">
                  <div className="row-between" style={{ marginBottom: 16 }}>
                    <h3>Compare groups</h3>
                    <label className="muted" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      Compare by
                      <select
                        value={xRow}
                        onChange={(e) => setXRow(e.target.value as FieldKey)}
                        style={{ width: "auto", minWidth: 160 }}
                      >
                        {FIELDS.filter((f) => f.key !== "stuck_step").map((f) => (
                          <option key={f.key} value={f.key}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Group</th>
                          {getField("stuck_step").values.map((v) => (
                            <th key={v.value}>{v.label}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {Object.entries(crosstab(filtered, xRow, "stuck_step")).map(([r, cols]) => (
                          <tr key={r}>
                            <td>{labelFor(xRow, r)}</td>
                            {getField("stuck_step").values.map((v) => (
                              <td key={v.value}>{cols[v.value] ?? 0}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="muted small" style={{ marginTop: 16 }}>
                    With few posts these counts are only a rough guide.
                  </p>
                </div>
              </div>
            </details>

            <p className="findings-export">
              <TextLink onClick={exportResults}>Download results (CSV)</TextLink>
              {" · "}
              <TextLink onClick={() => setScreen("share")}>Share with stakeholders</TextLink>
            </p>
          </section>
        )}

        {screen === "review" && (
          <section>
            <div className="screen-actions">
              <button type="button" className="btn" onClick={() => setScreen("share")}>
                Share dashboard
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setScreen("findings")}>
                Back to findings
              </button>
            </div>
            <p className="lead" style={{ marginBottom: 16 }}>
              Check the labels the AI gave each post. Changed one? Say why.
            </p>
            {tagged.length === 0 ? (
              <div className="card">
                <p className="muted">No posts labelled yet.</p>
              </div>
            ) : (
              <>
                <div className="row-between" style={{ marginBottom: 8 }}>
                  <p className="muted">
                    {needsReview.length === 0
                      ? "Nothing needs a look. Spot-check a few posts below."
                      : showAllReview
                        ? `Showing ${tagged.length} of ${tagged.length} posts.`
                        : `Showing ${needsReview.length} of ${tagged.length} posts that need a look.`}
                  </p>
                  {needsReview.length > 0 && (
                    <TextLink onClick={() => setShowAllReview((v) => !v)} className="small">
                      {showAllReview ? "Show only posts that need a look" : "Show all posts"}
                    </TextLink>
                  )}
                </div>
                <p className="muted small" style={{ marginBottom: 16 }}>
                  {done.length} tagged · {lowConf} low confidence · {corrected.length} changed by you · {failed.length} failed
                </p>
                <div className="card scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Post</th>
                        <th>Labels (AI, editable)</th>
                        <th>Why</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reviewItems.map((t) => (
                        <tr key={t.id}>
                          <td style={{ minWidth: 260, maxWidth: 360 }}>
                            <div className="muted">
                              {t.id} · {t.source}
                            </div>
                            {t.text}
                          </td>
                          {t.error ? (
                            <td colSpan={2} className="notice notice-error">{t.error}</td>
                          ) : (
                            <>
                              <td style={{ minWidth: 300 }}>
                                <div className="stack" style={{ gap: 8 }}>
                                  {FIELDS.map((f) => (
                                    <label key={f.key} className="muted" style={{ fontSize: "0.82rem" }}>
                                      {f.label}
                                      <select
                                        value={effective(t)[f.key]}
                                        onChange={(e) => override(t.id, f.key, e.target.value)}
                                        className={t.overrides?.[f.key] ? "changed" : undefined}
                                      >
                                        {f.values.map((v) => (
                                          <option key={v.value} value={v.value}>
                                            {v.label}
                                          </option>
                                        ))}
                                      </select>
                                    </label>
                                  ))}
                                </div>
                              </td>
                              <td style={{ minWidth: 220 }}>
                                <span className={`pill ${t.confidence}`}>
                                  {t.confidence === "high" ? "High" : t.confidence === "medium" ? "Medium" : "Low"} confidence
                                </span>
                                <div style={{ marginTop: 8 }}>{t.reason}</div>
                                {t.quote && <div className="quote" style={{ marginTop: 8 }}>“{t.quote}”</div>}
                                {t.notes?.what_was_said && (
                                  <p className="muted small" style={{ marginTop: 8 }}>
                                    <strong>What was said:</strong> {t.notes.what_was_said}
                                  </p>
                                )}
                                {t.notes?.unmet_need && (
                                  <p className="muted small" style={{ marginTop: 4 }}>
                                    <strong>Unmet need:</strong> {t.notes.unmet_need}
                                  </p>
                                )}
                                {t.overrides && Object.keys(t.overrides).length > 0 && (
                                  <input type="text" placeholder="Why did you change it?" value={t.correctionNote ?? ""} onChange={(e) => setNote(t.id, e.target.value)} style={{ marginTop: 8 }} />
                                )}
                              </td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        )}

        {screen === "validate" && (
          <section>
            <div className="screen-actions">
              <button type="button" className="btn" onClick={() => setScreen("share")}>
                Share dashboard
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setScreen("findings")}>
                Back to findings
              </button>
            </div>
            <p className="lead" style={{ marginBottom: 16 }}>
              Label about 20 posts yourself. We show how often the AI agrees with you.
            </p>
            <p className="muted" style={{ marginBottom: 16 }}>
              The AI&apos;s labels are hidden here so you label blind. We compare your labels with the AI&apos;s original labels, not your edits.
            </p>
            {done.length === 0 ? (
              <div className="card">
                <p className="muted">Add posts and tag them first.</p>
              </div>
            ) : (
              <>
                <div className="card">
                  <div className="row-between">
                    <strong>{goldCount} posts labelled by you</strong>
                    <TextLink onClick={exportEvidence}>Download Evidence Log data</TextLink>
                  </div>
                  {agree.length === 0 ? (
                    <p className="muted" style={{ marginTop: 16 }}>Label some posts below to see how often you agree.</p>
                  ) : (
                    <div className="scroll" style={{ marginTop: 16 }}>
                      <table>
                        <thead>
                          <tr>
                            <th>Label</th>
                            <th>Compared</th>
                            <th>Agreed</th>
                            <th>Agree</th>
                          </tr>
                        </thead>
                        <tbody>
                          {agree.map((a) => (
                            <tr key={a.field}>
                              <td>{getField(a.field).label}</td>
                              <td>{a.compared}</td>
                              <td>{a.matches}</td>
                              <td><strong>{a.pct.toFixed(0)}%</strong></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {agree.some((a) => a.mismatches.length > 0) && (
                    <>
                      <h3 style={{ marginTop: 16, marginBottom: 8 }}>Where you and the AI differed</h3>
                      <ul>
                        {agree.flatMap((a) => a.mismatches.map((m) => (
                          <li key={`${a.field}-${m.id}`}>
                            <strong>{m.id}</strong> · {getField(a.field).label}: you said <em>{labelFor(a.field, m.gold)}</em>, AI said <em>{labelFor(a.field, m.ai)}</em>
                          </li>
                        )))}
                      </ul>
                    </>
                  )}
                </div>

                <div className="card scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Post</th>
                        {GOLD_FIELDS.map((k) => (
                          <th key={k}>{getField(k).label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {done.map((t) => (
                        <tr key={t.id}>
                          <td style={{ minWidth: 260, maxWidth: 380 }}>
                            <div className="muted">{t.id}</div>
                            {t.text}
                          </td>
                          {GOLD_FIELDS.map((k) => (
                            <td key={k} style={{ minWidth: 150 }}>
                              <select value={t.gold?.[k] ?? ""} onChange={(e) => setGold(t.id, k, e.target.value)}>
                                <option value="">—</option>
                                {getField(k).values.map((v) => (
                                  <option key={v.value} value={v.value}>
                                    {v.label}
                                  </option>
                                ))}
                              </select>
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        )}

        {screen === "share" && (
          <section className="findings share-screen">
            <h1 className="hero-title">Share what you found</h1>
            <p className="hero-subtext">
              One file anyone can open. No login, no internet needed.
            </p>
            <div className="screen-actions">
              <button type="button" className="btn" onClick={exportDashboard}>
                Download dashboard
              </button>
              <button type="button" className="btn btn-secondary" onClick={exportResults}>
                Download data (CSV)
              </button>
            </div>
            <p className="share-links">
              <TextLink onClick={() => setScreen("findings")}>Back to findings</TextLink>
              {" · "}
              <TextLink onClick={startOver}>Start over</TextLink>
            </p>
          </section>
        )}
      </main>

      {modalOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="add-posts-title" ref={dialogRef}>
            <div className="modal-header">
              <h2 id="add-posts-title">Add posts</h2>
              <p className="muted small">Up to {MAX_ITEMS} posts at a time. Public text only.</p>
            </div>

            <fieldset className="segmented modal-switch">
              <legend className="visually-hidden">Choose how to add posts</legend>
              <div className="segmented-options">
                <label className="segment">
                  <input
                    type="radio"
                    name="add-mode"
                    value="paste"
                    checked={addMode === "paste"}
                    onChange={() => setAddMode("paste")}
                  />
                  <span>Paste text</span>
                </label>
                <label className="segment">
                  <input
                    type="radio"
                    name="add-mode"
                    value="csv"
                    checked={addMode === "csv"}
                    onChange={() => setAddMode("csv")}
                  />
                  <span>Upload CSV</span>
                </label>
              </div>
            </fieldset>

            {addMode === "paste" ? (
              <div className="modal-body">
                <textarea
                  data-autofocus
                  value={raw}
                  onChange={(e) => setRaw(e.target.value)}
                  placeholder={"First post…\n\nSecond post…"}
                />
                <p className="muted small">Separate posts with a blank line.</p>
              </div>
            ) : (
              <div className="modal-body">
                <input
                  data-autofocus
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => setCsvFile(e.target.files?.[0] ?? null)}
                />
                <p className="muted small">Needs a text column. Optional: id, source.</p>
                <details className="tips-disclosure">
                  <summary>CSV tips</summary>
                  <p className="muted small">
                    Add your own labels in <code>gold_stuck_step</code>, <code>gold_group_type</code> and other{" "}
                    <code>gold_&lt;field&gt;</code> columns so you can check how often the AI agrees with you.
                  </p>
                </details>
              </div>
            )}

            <div className="modal-footer">
              <button
                type="button"
                className="btn"
                onClick={handleAdd}
                disabled={addMode === "paste" ? !raw.trim() : !csvFile}
              >
                Add
              </button>
              <TextLink onClick={() => setModalOpen(false)}>Cancel</TextLink>
            </div>
          </div>
        </div>
      )}

      <footer className="app-footer">Student case study. Not affiliated with or endorsed by Google.</footer>
    </div>
  );
}
