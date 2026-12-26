"use client";

import { useEffect, useMemo, useState } from "react";
import { FIELDS, FIELD_KEYS, FieldKey, getField, labelFor } from "@/lib/codebook";
import { Item, Tagged, agreement, countBy, crosstab, effective, rankOpportunities } from "@/lib/analyze";
import { parseCSV, toCSV } from "@/lib/csv";
import { SAMPLE_POSTS } from "@/lib/sample";

const BATCH = 8;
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
type ThemeChoice = "auto" | "light" | "dark";
type Tab = "input" | "results" | "dashboard" | "validate";

function download(name: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function Bars({ counts, field }: { counts: Record<string, number>; field: FieldKey }) {
  const total = Object.values(counts).reduce((s, n) => s + n, 0) || 1;
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  return (
    <div>
      {entries.map(([v, n]) => (
        <div className="bar-row" key={v}>
          <span className="bar-label">{labelFor(field, v)}</span>
          <div className="bar-track" role="presentation">
            <div className="bar-fill" style={{ width: `${(n / total) * 100}%` }} />
          </div>
          <span className="bar-count">{n} of {total}</span>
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
  const [tab, setTab] = useState<Tab>("input");
  const [raw, setRaw] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [tagged, setTagged] = useState<Tagged[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [influence, setInfluence] = useState<Record<string, number>>(DEFAULT_INFLUENCE);
  const [xRow, setXRow] = useState<FieldKey>("group_type");
  const [theme, setTheme] = useState<ThemeChoice>("auto");

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem("theme");
    } catch {
      // Storage may be unavailable; keep the system setting.
    }
    const choice: ThemeChoice = saved === "light" || saved === "dark" || saved === "auto" ? saved : "auto";
    setTheme(choice);
    document.documentElement.dataset.theme = choice;
  }, []);

  function chooseTheme(choice: ThemeChoice) {
    setTheme(choice);
    document.documentElement.dataset.theme = choice;
    try {
      localStorage.setItem("theme", choice);
    } catch {
      // Ignore storage errors and still apply the choice for this visit.
    }
  }

  const done = useMemo(() => tagged.filter((t) => !t.error), [tagged]);
  const failed = useMemo(() => tagged.filter((t) => t.error), [tagged]);

  function loadText() {
    const lines = raw
      .split(/\n\s*\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, MAX_ITEMS);
    setItems(lines.map((text, i) => ({ id: `p${i + 1}`, source: "Pasted", text })));
    setTagged([]);
    setError("");
  }

  function loadSample() {
    setItems(SAMPLE_POSTS.map((p, i) => ({ id: `demo${i + 1}`, source: p.source, text: p.text })));
    setTagged([]);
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
    if (rows.length - 1 > MAX_ITEMS) setError(`Only the first ${MAX_ITEMS} rows were loaded.`);
  }

  async function runTagging() {
    setBusy(true);
    setError("");
    const results: Tagged[] = [];
    try {
      for (let i = 0; i < items.length; i += BATCH) {
        const batch = items.slice(i, i + BATCH);
        setProgress(`Tagging ${Math.min(i + BATCH, items.length)} of ${items.length}…`);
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
          setProgress(`Free-tier limit reached, waiting 20s then retrying (${Math.min(i + BATCH, items.length)} of ${items.length})…`);
          await new Promise((r) => setTimeout(r, 20000));
        }
        if (!res.ok) throw new Error(data.error ?? "Request failed");
        for (const b of batch) {
          const r = (data.results as any[]).find((x) => x.id === b.id);
          if (!r || r.error) {
            results.push({ ...b, tags: {} as Tagged["tags"], reason: "", quote: "", confidence: "low", error: r?.error ?? "No result" });
          } else {
            results.push({ ...b, tags: r.tags, reason: r.reason, quote: r.quote, confidence: r.confidence });
          }
        }
        setTagged([...results]);
      }
      setTab("results");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setTagged([...results]);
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
    const upd = (arr: { id: string; gold?: Partial<Record<FieldKey, string>> }[]) => arr;
    void upd;
    setItems((prev) => prev.map((t) => (t.id === id ? { ...t, gold: { ...(t.gold ?? {}), [key]: value || undefined } } : t)));
    setTagged((prev) => prev.map((t) => (t.id === id ? { ...t, gold: { ...(t.gold ?? {}), [key]: value || undefined } } : t)));
  }

  const opps = useMemo(() => rankOpportunities(done, influence), [done, influence]);
  const agree = useMemo(() => agreement(done, GOLD_FIELDS), [done]);
  const goldCount = done.filter((t) => t.gold && Object.keys(t.gold).length).length;
  const corrected = done.filter((t) => t.overrides && Object.keys(t.overrides).length);
  const lowConf = done.filter((t) => t.confidence === "low").length;
  const stuckTotal = opps.reduce((sum, o) => sum + o.count, 0);
  const top = opps[0];
  const sentimentCounts = countBy(done, "sentiment_type");
  const sentimentTotal = Object.values(sentimentCounts).reduce((a, b) => a + b, 0);
  const sentimentOrder: { value: string; label: string; status: "error" | "warning" | "success" }[] = [
    { value: "complaint", label: "Complaint", status: "error" },
    { value: "neutral", label: "Neutral story / question", status: "warning" },
    { value: "success", label: "Success story", status: "success" },
  ];

  function exportResults() {
    const head = ["id", "source", "text", ...FIELD_KEYS.map((k) => `ai_${k}`), ...FIELD_KEYS.map((k) => `final_${k}`), "reason", "quote", "confidence", "correction_note"];
    const rows = tagged
      .filter((t) => !t.error)
      .map((t) => [t.id, t.source, t.text, ...FIELD_KEYS.map((k) => t.tags[k]), ...FIELD_KEYS.map((k) => effective(t)[k]), t.reason, t.quote, t.confidence, t.correctionNote ?? ""]);
    download("tagged-results.csv", toCSV([head, ...rows]));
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

  const TABS: [Tab, string][] = [
    ["input", "1 Add posts"],
    ["results", "2 Review labels"],
    ["dashboard", "3 What we found"],
    ["validate", "4 Check the AI"],
  ];

  return (
    <>
      <main>
        <header className="app-header">
          <div>
            <h1>Shared-Expense Discovery Engine</h1>
            <p className="lead">
              Add public posts about splitting money in India. The AI labels each post so you can see what gets in the way of settling.
            </p>
          </div>
          <fieldset className="theme-switch">
            <legend>Theme</legend>
            <div className="theme-options">
              {(["auto", "light", "dark"] as ThemeChoice[]).map((choice) => (
                <label className="theme-option" key={choice}>
                  <input
                    type="radio"
                    name="theme"
                    value={choice}
                    checked={theme === choice}
                    onChange={() => chooseTheme(choice)}
                  />
                  <span>{choice === "auto" ? "Auto" : choice === "light" ? "Light" : "Dark"}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </header>

        <div className="tabs" role="tablist">
          {TABS.map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} className="tab" onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </div>

        {error && (
          <div className="notice notice-error" role="alert">
            <span className="status-dot error" aria-hidden="true" />
            <span><strong>Could not finish:</strong> {error}</span>
          </div>
        )}

        {tab === "input" && (
          <section className="stack">
            <div className="card">
              <h2>Try it with demo posts</h2>
              <p className="muted" style={{ marginBottom: 16 }}>
                Loads 12 made-up posts so you can try the tool. Do not count them as real evidence.
              </p>
              <button className="btn btn-secondary" onClick={loadSample}>
                Load demo posts
              </button>
            </div>

            <div className="card">
              <h2>Paste posts</h2>
              <p className="muted" style={{ marginBottom: 16 }}>
                Put a blank line between posts. Use public text only: no names, phone numbers, UPI IDs or payment details.
              </p>
              <textarea value={raw} onChange={(e) => setRaw(e.target.value)} placeholder={"First post…\n\nSecond post…"} />
              <div className="row" style={{ marginTop: 16 }}>
                <button className="btn btn-secondary" onClick={loadText} disabled={!raw.trim()}>
                  Load pasted posts
                </button>
              </div>
            </div>

            <div className="card">
              <h2>Upload a CSV file</h2>
              <p className="muted" style={{ marginBottom: 16 }}>
                Needs a <code>text</code> column. Optional: <code>id</code>, <code>source</code>, and your own labels in <code>gold_stuck_step</code>,
                {" "}<code>gold_group_type</code>, etc.
              </p>
              <input type="file" accept=".csv,text/csv" onChange={(e) => e.target.files?.[0] && loadCSV(e.target.files[0])} />
            </div>

            <div className="card">
              <div className="row-between">
                <div>
                  <strong>{items.length}</strong> posts loaded <span className="muted">(max {MAX_ITEMS})</span>
                </div>
                <button className="btn" onClick={runTagging} disabled={busy || items.length === 0}>
                  {busy ? progress || "Working…" : "Tag with AI"}
                </button>
              </div>
              {items.length > 0 && !busy && (
                <p className="muted" style={{ marginTop: 16 }}>
                  Ready to label. Check every label before you use the results.
                </p>
              )}
              <div className="notice" style={{ marginTop: 16 }}>
                <span className="status-dot warning" aria-hidden="true" />
                <span>
                  Public posts are mostly from people who are annoyed. Fast, quiet settlements rarely get posted, so this view misses them.
                </span>
              </div>
            </div>
          </section>
        )}

        {tab === "results" && (
          <section>
            <p className="lead" style={{ marginBottom: 16 }}>
              Check the labels the AI gave each post. Changed one? Say why.
            </p>
            {tagged.length === 0 ? (
              <div className="card">
                <p className="muted">No posts labelled yet.</p>
              </div>
            ) : (
              <>
                <div className="card">
                  <div className="row-between">
                    <button className="btn btn-secondary" onClick={exportResults}>
                      Download tagged CSV
                    </button>
                    <span className="muted">
                      {done.length} tagged · {lowConf} need a closer look · {corrected.length} changed by you · {failed.length} failed
                    </span>
                  </div>
                </div>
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
                      {tagged.map((t) => (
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

        {tab === "dashboard" && (
          <section className="findings">
            {done.length === 0 ? (
              <div className="card">
                <p className="muted">Add posts and tag them first.</p>
                <button className="btn btn-secondary" style={{ marginTop: 16 }} onClick={() => setTab("input")}>
                  Go to Add posts
                </button>
              </div>
            ) : (
              <>
                <div className="row" style={{ marginBottom: 16 }}>
                  <span className="chip">Based on {done.length} posts</span>
                </div>

                {done.length < 30 && (
                  <div className="notice" role="status">
                    <span className="status-dot warning" aria-hidden="true" />
                    <span>Early read. Add more posts (aim for 100) before drawing conclusions.</span>
                  </div>
                )}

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

                <div className="card">
                  <h2>What people posted</h2>
                  <div className="stacked-bar" role="presentation">
                    {sentimentOrder.map((s) => {
                      const n = sentimentCounts[s.value] ?? 0;
                      return n > 0 ? (
                        <div
                          key={s.value}
                          className={`stacked-segment ${s.status}`}
                          style={{ width: `${(n / (sentimentTotal || 1)) * 100}%` }}
                          title={`${s.label}: ${n} of ${sentimentTotal}`}
                        />
                      ) : null;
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
                      <Bars counts={countBy(done, "settle_method")} field="settle_method" />
                    </div>
                    <div className="details-section">
                      <h3>Do they trust the balances?</h3>
                      <Bars counts={countBy(done, "trust_signal")} field="trust_signal" />
                    </div>
                    <div className="details-section">
                      <h3>Did it feel awkward?</h3>
                      <Bars counts={countBy(done, "awkwardness")} field="awkwardness" />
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
                            {Object.entries(crosstab(done, xRow, "stuck_step")).map(([r, cols]) => (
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
              </>
            )}
          </section>
        )}

        {tab === "validate" && (
          <section>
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
                    <button className="btn btn-secondary" onClick={exportEvidence}>
                      Download Evidence Log data
                    </button>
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
      </main>
      <footer className="app-footer">Student case study. Not affiliated with or endorsed by Google.</footer>
    </>
  );
}
