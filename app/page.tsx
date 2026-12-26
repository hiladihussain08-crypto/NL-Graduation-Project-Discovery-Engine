"use client";

import { useMemo, useState } from "react";
import { FIELDS, FIELD_KEYS, FieldKey, getField, labelFor } from "@/lib/codebook";
import { Item, Tagged, agreement, countBy, crosstab, effective, rankOpportunities } from "@/lib/analyze";
import { parseCSV, toCSV } from "@/lib/csv";
import { SAMPLE_POSTS } from "@/lib/sample";

const BATCH = 8;
const MAX_ITEMS = 120;
const GOLD_FIELDS: FieldKey[] = ["sentiment_type", "group_type", "stuck_step", "settle_method"];
const DEFAULT_INFLUENCE: Record<string, number> = {
  added_late: 4,
  unseen: 4,
  amount_disputed: 3,
  intent_delay: 2,
  payment_friction: 1,
  paid_not_recorded: 4,
};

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
          <span>{labelFor(field, v)}</span>
          <div className="bar-track">
            <div className="bar-fill" style={{ width: `${(n / total) * 100}%` }} />
          </div>
          <span>
            {n} ({Math.round((n / total) * 100)}%)
          </span>
        </div>
      ))}
    </div>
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
    ["input", "1. Input"],
    ["results", `2. Tagged posts${tagged.length ? ` (${tagged.length})` : ""}`],
    ["dashboard", "3. Themes & opportunities"],
    ["validate", "4. Validate (golden set)"],
  ];

  return (
    <main>
      <h1>Shared-Expense Discovery Engine</h1>
      <p className="lead">
        Paste public posts about splitting money in India, tag them against an editable codebook, and see which step of the
        settlement chain keeps balances open. Built for the Google Pay growth case: shared expenses settled within 7 days.
      </p>

      <div className="tabs" role="tablist">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className="tab" onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>

      {error && <div className="err">{error}</div>}

      {tab === "input" && (
        <section>
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Try it in one click</h3>
            <p className="muted">Loads 12 illustrative posts written for this demo. They are synthetic, not real evidence.</p>
            <button className="btn ghost" onClick={loadSample}>
              Load demo posts
            </button>
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>Paste posts</h3>
            <p className="muted">Separate posts with a blank line. Public text only: no names, phone numbers, UPI IDs or payment details.</p>
            <textarea value={raw} onChange={(e) => setRaw(e.target.value)} placeholder={"First post…\n\nSecond post…"} />
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn ghost" onClick={loadText} disabled={!raw.trim()}>
                Load pasted posts
              </button>
            </div>
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>Upload CSV</h3>
            <p className="muted">
              Needs a <code>text</code> column. Optional: <code>id</code>, <code>source</code>, and hand labels as <code>gold_stuck_step</code>,
              <code> gold_group_type</code>, etc.
            </p>
            <input type="file" accept=".csv,text/csv" onChange={(e) => e.target.files?.[0] && loadCSV(e.target.files[0])} />
          </div>

          <div className="card">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <div>
                <strong>{items.length}</strong> posts loaded <span className="muted">(max {MAX_ITEMS})</span>
              </div>
              <button className="btn" onClick={runTagging} disabled={busy || items.length === 0}>
                {busy ? progress || "Working…" : "Tag with AI"}
              </button>
            </div>
            <div className="note">
              Public posts over-represent complaints, and quick settlements leave no trace. The engine tags every post as complaint, neutral or
              success so you can see that bias instead of hiding it. It cannot see silent successes, so state that limit in your findings.
            </div>
          </div>
        </section>
      )}

      {tab === "results" && (
        <section>
          {tagged.length === 0 ? (
            <p className="muted">Nothing tagged yet.</p>
          ) : (
            <>
              <div className="row" style={{ marginBottom: 8 }}>
                <button className="btn ghost" onClick={exportResults}>
                  Download tagged CSV
                </button>
                <span className="muted">
                  {done.length} tagged · {lowConf} low-confidence · {corrected.length} corrected by you · {failed.length} failed
                </span>
              </div>
              <p className="muted">Disagree with a label? Change it and add why. Corrections feed the Evidence Log export.</p>
              <div className="scroll">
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
                          <td colSpan={2} className="err">
                            {t.error}
                          </td>
                        ) : (
                          <>
                            <td style={{ minWidth: 300 }}>
                              <div className="grid2" style={{ gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                                {FIELDS.map((f) => (
                                  <label key={f.key} className="muted" style={{ fontSize: "0.78rem" }}>
                                    {f.label}
                                    <select
                                      value={effective(t)[f.key]}
                                      onChange={(e) => override(t.id, f.key, e.target.value)}
                                      style={t.overrides?.[f.key] ? { borderColor: "var(--warn)" } : undefined}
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
                              <span className={`pill ${t.confidence}`}>{t.confidence} confidence</span>
                              <div>{t.reason}</div>
                              {t.quote && <div className="quote">“{t.quote}”</div>}
                              {t.overrides && Object.keys(t.overrides).length > 0 && (
                                <input type="text" placeholder="Why did you correct it?" value={t.correctionNote ?? ""} onChange={(e) => setNote(t.id, e.target.value)} style={{ marginTop: 6 }} />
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
        <section>
          {done.length === 0 ? (
            <p className="muted">Tag some posts first.</p>
          ) : (
            <>
              <div className="card">
                <h3 style={{ marginTop: 0 }}>Post type (bias check)</h3>
                <Bars counts={countBy(done, "sentiment_type")} field="sentiment_type" />
                <p className="muted">If complaints dominate, remember that people post when annoyed. Quick, quiet settlements are mostly invisible here.</p>
              </div>

              <div className="card">
                <h3 style={{ marginTop: 0 }}>Where expenses got stuck</h3>
                <Bars counts={countBy(done, "stuck_step")} field="stuck_step" />
              </div>

              <div className="card">
                <h3 style={{ marginTop: 0 }}>Ranked opportunity areas</h3>
                <p className="muted">
                  Score = share of blocked posts × how much the product could influence that step (your 1–5 judgement, editable). Constraints apply:
                  no reminders, no incentives, no UPI changes.
                </p>
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Stuck step</th>
                        <th>Posts</th>
                        <th>Share of blocked</th>
                        <th>Product influence (1–5)</th>
                        <th>Score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {opps.map((o) => (
                        <tr key={o.step}>
                          <td>{labelFor("stuck_step", o.step)}</td>
                          <td>{o.count}</td>
                          <td>{o.share.toFixed(0)}%</td>
                          <td>
                            <select value={o.influence} onChange={(e) => setInfluence({ ...influence, [o.step]: Number(e.target.value) })} style={{ width: 70 }}>
                              {[1, 2, 3, 4, 5].map((n) => (
                                <option key={n}>{n}</option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <strong>{o.score.toFixed(0)}</strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="muted">Default influence values are starting guesses, not findings. Change them and explain your reasoning in the deck.</p>
              </div>

              <div className="grid2">
                <div className="card">
                  <h3 style={{ marginTop: 0 }}>How they settled</h3>
                  <Bars counts={countBy(done, "settle_method")} field="settle_method" />
                </div>
                <div className="card">
                  <h3 style={{ marginTop: 0 }}>Trust in the numbers</h3>
                  <Bars counts={countBy(done, "trust_signal")} field="trust_signal" />
                  <h3>Awkwardness mentioned</h3>
                  <Bars counts={countBy(done, "awkwardness")} field="awkwardness" />
                </div>
              </div>

              <div className="card">
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <h3 style={{ margin: 0 }}>Stuck step by …</h3>
                  <select value={xRow} onChange={(e) => setXRow(e.target.value as FieldKey)} style={{ width: 220 }}>
                    {FIELDS.filter((f) => f.key !== "stuck_step").map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>{getField(xRow).label}</th>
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
                <p className="muted">With small samples these counts are directional, not statistically solid. Say so when you present them.</p>
              </div>
            </>
          )}
        </section>
      )}

      {tab === "validate" && (
        <section>
          <p className="lead">
            Build your golden set: hand-label about 20 posts <em>before</em> trusting the engine. The AI&apos;s labels are hidden here so you label blind. Agreement
            compares your labels with the AI&apos;s original labels, not your corrections.
          </p>
          {done.length === 0 ? (
            <p className="muted">Tag some posts first.</p>
          ) : (
            <>
              <div className="card">
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <strong>{goldCount} posts hand-labelled</strong>
                  <button className="btn ghost" onClick={exportEvidence}>
                    Download Evidence Log data
                  </button>
                </div>
                {agree.length === 0 ? (
                  <p className="muted">Label some posts below to see agreement.</p>
                ) : (
                  <div className="scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Field</th>
                          <th>Compared</th>
                          <th>Agreed</th>
                          <th>Agreement</th>
                        </tr>
                      </thead>
                      <tbody>
                        {agree.map((a) => (
                          <tr key={a.field}>
                            <td>{getField(a.field).label}</td>
                            <td>{a.compared}</td>
                            <td>{a.matches}</td>
                            <td>
                              <strong>{a.pct.toFixed(0)}%</strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {agree.some((a) => a.mismatches.length > 0) && (
                  <>
                    <h3>Where the engine failed</h3>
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

              <div className="scroll">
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
  );
}
