// Fill in the gaps: looks your books up in the catalogue and offers the facts they're missing.
// Nothing changes until you accept; facts you already have are never replaced.
// Interface: createGaps({ library, catalogue, onChange }) -> { render(el), running() }
//  - render(el) draws the sheet and wires its buttons; onChange() is called (at most about once a second)
//    while lookups run, so the app can redraw the sheet if it's open.
//  - accepting calls library.act("fill", ids, { byId }) once, so one Undo takes it all back.
// Lookups keep going while the sheet is closed, and finished ones are kept by the catalogue, so a second run is quick.

const GAPS = ["year", "pages", "publisher", "isbns", "genres", "series", "language"];
const NAMES = { year: "first published", pages: "pages", publisher: "publisher", isbns: "ISBN", genres: "genres", series: "series", language: "language" };
const SRC = { openlibrary: "Open Library", wikidata: "Wikidata", google: "Google Books", stacks: "the built-in list (Open Library)" };
const LANGS = { en: "English", ro: "Romanian", fr: "French", de: "German", es: "Spanish", it: "Italian", ru: "Russian", pt: "Portuguese", pl: "Polish", ja: "Japanese" };
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nameOf = n => String(n ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/^(the|a|an) /, "");
const empty = v => v == null || v === "" || (Array.isArray(v) && !v.length);
const CONCURRENT = 2; // two books in flight keeps every source busy at its own pace; the catalogue does the pacing

// what the record would add to this book: only facts the book doesn't have yet
export function proposal(b, rec) {
  const facts = {}, from = {};
  if (!rec) return null;
  for (const f of GAPS) {
    if (f === "series") continue;
    if (empty(b[f]) && !empty(rec[f])) { facts[f] = rec[f]; from[f] = rec.from?.[f]?.split("+")[0] || "catalogue"; }
  }
  if (rec.series && empty(b.series)) {
    facts.series = rec.series; from.series = rec.from.series;
    if (rec.seriesIndex != null) { facts.seriesIndex = rec.seriesIndex; from.seriesIndex = rec.from.seriesIndex; }
  } else if (rec.series && b.series && b.seriesIndex == null && rec.seriesIndex != null && rec.series.toLowerCase() === String(b.series).toLowerCase()) {
    facts.seriesIndex = rec.seriesIndex; from.seriesIndex = rec.from.seriesIndex;
  }
  // the series' own ID, so the same series spelt two ways stays one (only when it's the same series by name)
  if (rec.seriesIds && empty(b.seriesIds) && (facts.series || (b.series && nameOf(b.series) === nameOf(rec.series)))) { facts.seriesIds = rec.seriesIds; from.seriesIds = rec.from.seriesIds; }
  if (rec.ids && empty(b.ids)) { facts.ids = rec.ids; from.ids = "catalogue"; }
  const shown = Object.keys(facts).filter(f => f !== "ids" && f !== "seriesIds");
  return shown.length ? { facts, from, shown } : null;
}

export function createGaps({ library, catalogue, onChange = () => {} }) {
  const S = { on: false, queue: [], done: 0, total: 0, missed: 0, found: new Map(), picked: new Set(), asked: new Set(), t0: 0, workers: 0 };
  let pending = null;
  const changed = (now) => { if (now) { clearTimeout(pending); pending = null; return onChange(); } if (!pending) pending = setTimeout(() => { pending = null; onChange(); }, 900); };
  const gapsOf = b => GAPS.filter(f => (f === "series" ? false : empty(b[f])));
  const lacking = () => library.all().filter(b => gapsOf(b).length);

  async function worker() {
    S.workers++;
    while (S.on && S.queue.length) {
      const id = S.queue.shift(), b = library.get(id);
      if (!b) continue;
      try {
        const r = await catalogue.find({ title: b.title, author: b.author });
        if (r.missed.length) S.missed++;
        const p = proposal(library.get(id) || b, r.record);
        if (p) { S.found.set(id, { ...p, sure: r.sure, record: r.record }); if (r.sure) S.picked.add(id); }
        S.asked.add(id);
      } catch { S.missed++; }
      S.done++;
      changed();
    }
    S.workers--;
    if (!S.workers) { S.on = false; changed(true); }
  }
  function start() {
    if (S.on) return;
    if (!S.queue.length && S.done) { S.asked.clear(); S.done = 0; S.missed = 0; } // "look again": finished lookups come back from the catalogue's store at once
    const todo = lacking().map(b => b.id).filter(id => !S.asked.has(id) && !S.found.has(id));
    S.queue = todo; S.total = S.done + todo.length; S.on = true; S.t0 = Date.now(); S.startDone = S.done;
    for (let i = 0; i < CONCURRENT; i++) worker();
    changed(true);
  }
  function pause() { S.on = false; changed(true); }
  function accept(ids) {
    const byId = {};
    for (const id of ids) { const f = S.found.get(id); if (f) byId[id] = { facts: f.facts, from: f.from }; }
    const list = Object.keys(byId);
    if (!list.length) return null;
    const r = library.act("fill", list, { byId });
    if (r.ok) { S.lastAccepted = list.map(id => [id, S.found.get(id)]); for (const id of list) { S.found.delete(id); S.picked.delete(id); } }
    changed(true);
    return r;
  }

  // Undo straight after accepting puts those books back on the list, ticked as they were
  library.subscribe?.(e => {
    if (e?.type === "undo" && S.lastAccepted) { for (const [id, f] of S.lastAccepted) { S.found.set(id, f); S.picked.add(id); } S.lastAccepted = null; changed(true); }
    else if (e?.type && e.type !== "fill") S.lastAccepted = null;
  });

  function eta() {
    const n = S.done - (S.startDone || 0), left = S.queue.length;
    if (!S.on || n < 3 || !left) return "";
    const per = (Date.now() - S.t0) / n, min = Math.round((per * left) / 60000);
    return min < 1 ? "under a minute left" : `about ${min} minute${min === 1 ? "" : "s"} left`;
  }
  const fmt = (f, v) => f === "isbns" ? v[0] : f === "genres" ? v.slice(0, 3).join(", ") : f === "language" ? LANGS[v] || v : f === "seriesIndex" ? `no. ${v}` : String(v);
  function row(id, f) {
    const b = library.get(id); if (!b) return "";
    const chips = f.shown.map(k => `<span class="gp-f" title="From ${esc(SRC[f.from[k]] || f.from[k])}"><small>${esc(NAMES[k] || "number in series")}</small>${esc(fmt(k, f.facts[k]))}</span>`).join("");
    const found = f.sure ? "" : `<p class="gp-who">Found <b>${esc(f.record.title)}</b> by ${esc(f.record.author || "?")}${f.record.year ? `, ${esc(f.record.year)}` : ""}. Is that this book?</p>`;
    return `<li class="gp-row${f.sure ? "" : " gp-unsure"}"><label><input type="checkbox" data-gpick="${esc(id)}" ${S.picked.has(id) ? "checked" : ""}>
      <span class="gp-t"><b>${esc(String(b.title).split(":")[0])}</b> <span>${esc(b.author)}</span></span></label>${found}<div class="gp-fs">${chips}</div></li>`;
  }

  function render(el) {
    const all = library.all(), lack = lacking();
    const counts = GAPS.filter(f => f !== "series").map(f => [f, all.filter(b => empty(b[f])).length]).filter(([, n]) => n);
    const sure = [...S.found].filter(([, f]) => f.sure), check = [...S.found].filter(([, f]) => !f.sure);
    const pct = S.total ? Math.round((100 * S.done) / S.total) : 0;
    const status = S.on ? `Looking up ${S.done} of ${S.total}${eta() ? `, ${eta()}` : ""}.`
      : S.done ? `Looked up ${S.done} of ${S.total}${S.queue.length ? " (paused)" : ""}.${S.missed ? ` ${S.missed} couldn't be checked fully this time; running again tries them again.` : ""}`
      : `${lack.length} of your ${all.length} books are missing something.`;
    el.innerHTML = `<div class="gp-head"><div><h2>Fill in the gaps</h2><p>Looks your books up on Open Library and Wikidata and offers the details they're missing. Nothing changes until you accept, and details you already have are never replaced.</p></div></div>
      <div class="gp-sum">${counts.map(([f, n]) => `<span><b>${n}</b> without ${esc(NAMES[f] === "first published" ? "a first-published year" : NAMES[f] === "ISBN" ? "an ISBN" : NAMES[f] === "pages" ? "a page count" : NAMES[f] === "language" ? "a language" : NAMES[f])}</span>`).join("")}</div>
      <div class="gp-bar"><button type="button" class="btn ink" data-gp="${S.on ? "pause" : "start"}">${S.on ? "Pause" : S.done && S.queue.length ? "Carry on" : S.done ? "Look again" : `Look up ${lack.length} books`}</button>
        <div class="gp-prog" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div><p class="hint" aria-live="polite">${status}</p></div>
      ${S.found.size ? `<div class="gp-acts"><button type="button" class="btn ink" data-gp="accept" ${S.picked.size ? "" : "disabled"}>Add the details to ${S.picked.size} book${S.picked.size === 1 ? "" : "s"}</button>
        <button type="button" class="lnk" data-gp="all">Tick every match I'm sure of</button><button type="button" class="lnk" data-gp="none">Untick all</button></div>` : ""}
      ${check.length ? `<h3 class="gp-h">Check these ${check.length}<small>the match isn't certain, so they start unticked</small></h3><ul class="gp-list">${check.map(([id, f]) => row(id, f)).join("")}</ul>` : ""}
      ${sure.length ? `<h3 class="gp-h">Ready to add, ${sure.length}<small>title and author match</small></h3><ul class="gp-list">${sure.map(([id, f]) => row(id, f)).join("")}</ul>` : ""}
      ${!S.on && S.done && !S.found.size ? `<p class="hint">Nothing new to add${S.missed ? " this time" : ""}.</p>` : ""}`;
    el.onclick = e => {
      const a = e.target.closest("[data-gp]")?.dataset.gp;
      if (a === "start") start(); else if (a === "pause") pause();
      else if (a === "accept") { const r = accept([...S.picked]); if (r) el.dispatchEvent(new CustomEvent("gaps-toast", { bubbles: true, detail: r })); }
      else if (a === "all") { for (const [id, f] of S.found) if (f.sure) S.picked.add(id); changed(true); }
      else if (a === "none") { S.picked.clear(); changed(true); }
    };
    el.onchange = e => { const id = e.target.dataset?.gpick; if (!id) return; e.target.checked ? S.picked.add(id) : S.picked.delete(id); changed(true); };
  }

  return { render, running: () => S.on };
}
