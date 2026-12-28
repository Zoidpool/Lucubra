// App: loads the data, keeps the query in the address, and wires the sentence, the views and the tools together.
import { createLibrary, today, STATUS, ownFinish, hasRead, fmtFinished, finishDate, finishedIn, finishYears, MONTHS, MONTHS_SHORT, COPIES } from "./library.js?v=e641803c3d";
import { openLibrary, startOwnLibrary } from "./source.js?v=e641803c3d";
import { createPrefs } from "./prefs.js?v=e641803c3d";
import { SITE, siteLibrary } from "./site.js?v=e641803c3d";
import { createCatalogue, browserCache } from "./catalogue.js?v=e641803c3d";
import { createGaps } from "./gaps.js?v=e641803c3d";
import { createImporter } from "./importer.js?v=e641803c3d";
import { stacksInWorker } from "./stacks.js?v=e641803c3d";
import { entry as nameEntry } from "./name.js?v=e641803c3d";
import { makeTaste, pickWeighted } from "./taste.js?v=e641803c3d";
import { createCovers, clothOf } from "./covers.js?v=e641803c3d";
import { LISTS } from "./taste.js?v=e641803c3d";
import { createReader } from "./reader.js?v=e641803c3d";
import { sound } from "./sound.js?v=e641803c3d";
import { createTimer, clock } from "./timer.js?v=e641803c3d";
import { diary, acquire } from "./rooms.js?v=e641803c3d";
import { FACETS, OPTIONAL, GROUPS, SORTS, SORT_KEYS, VIEWS, MULTI, BAR, SECTIONS, vals, matches, toggle, sortOf, phrase, label, context, fromHash, toHash, run, and } from "./query.js?v=e641803c3d";
import * as shelfArr from "./arrange.js?v=e641803c3d";
import { next, PRESETS, applyPreset, whichView, ROOMS, roomOf as roomFor, layoutOf } from "./state.js?v=e641803c3d";
import { createViews } from "./views.js?v=e641803c3d";
import { morph, snapshot } from "./flip.js?v=e641803c3d";
import { face } from "./shelf.js?v=e641803c3d";
import { startCursor } from "./cursor.js?v=e641803c3d";
import { createTriage } from "./triage.js?v=e641803c3d";
import { createProfile, cleanName, whose, copyDue, NAME_MAX } from "./profile.js?v=e641803c3d";
import { createInstall, inApp } from "./install.js?v=e641803c3d";
import { native, HERE, saveFile } from "./native.js?v=e641803c3d";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = s => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const $ = s => document.querySelector(s);

// Where the library comes from (the artifact's files, this browser, the files beside the page) and where changes go: source.js.
// On the public site: the sample library (SITE.sample) shows until a visitor brings their own; ?sample shows it again
// without touching theirs. The sample is never saved: changes to it last until the page is reloaded.
const { askSample, options } = siteLibrary();
const src = await openLibrary({ ...options, onReadOnly: () => banner("This is a read-only copy: changes stay in this tab.") });
const isSample = src.origin === "sample";
// the sample is never saved (source.js), and nothing about it is remembered as the visitor's own (prefs.js)
const books = src.books, store = src.store, wiki = {}, meta = {};
const prefs = createPrefs({ keep: !isSample });
sound.keep(prefs);

const library = createLibrary(books, store);
// Import: one sheet to bring a whole library in (Goodreads, StoryGraph, LibraryThing, Libib or a spreadsheet); afterwards, show everything that arrived
// or to put a downloaded copy back (backup.js)
const importer = createImporter({ library, toast: (m, ok) => toast(m, ok), onDownload: () => downloadLibrary(), lastCopy: () => prefs.get("copied"), remember: src.remember, onDone: r => { if (r.name && !prefs.get("name")) setName(r.name); sheet.close(); setState({ s: "all", g: "shelf", o: "title" }); if (r.added && !r.restored) setTimeout(() => toast(`Added ${r.added} book${r.added === 1 ? "" : "s"}. Fill in the gaps can look up their missing details.`, true), 2600); } });
// the catalogue keeps finished lookups in this browser; a Google Books key, if you set one, lets it ask Google too
const stacks = stacksInWorker({ url: new URL("data/stacks.json?v=38e245c048", location.href).href, isbns: new URL("data/isbns.bin?v=a50641a32e", location.href).href });
const catalogue = createCatalogue({ cache: browserCache(), stacks, googleKey: prefs.get("google") || null });
const gaps = createGaps({ library, catalogue, onChange: () => { if (sheetKind === "gaps") openSheet("gaps"); } });
const covers = createCovers(meta, wiki);
const timer = createTimer(prefs);
{ const { start, stop } = timer; timer.start = id => { start(id); dock(); }; timer.stop = () => { const r = stop(); dock(); return r; }; }
let tasteFor = makeTaste(library.all());
const taste = b => tasteFor(b);

// ---------- state: the query lives in the address; view settings live in this tab ----------
// every shelf in the library (the shelf arrangement's rules need them: js/arrange.js)
const shelves = () => shelfArr.shelvesOf(library.all());
let st = shelfArr.tidy(fromHash(location.hash), shelves());
// a library with nothing read yet opens on every book: "books I've read" would be an empty page
if (!location.hash && books.length && !books.some(hasRead)) { st = next(st, { s: "all" }, shelves()).st; history.replaceState(null, "", "#" + toHash(st)); }
if (location.hash && "#" + toHash(st) !== location.hash) history.replaceState(null, "", "#" + toHash(st)); // the address shows what counts
const ui = { size: 168, selecting: false, picked: [], open: [], marks: false, ...(prefs.get("ui") || {}) };
const keepUI = () => prefs.set("ui", ui);
// every change goes through js/state.js (the rules); this only writes the address and redraws.
// fresh: a new look at the library rather than a change to this one; whole: st is already the whole new state
function setState(patch, { push = true, fresh = false, whole = false } = {}) {
  const r = whole ? { st: patch, reopen: true } : next(st, patch, shelves(), { fresh });
  st = r.st;
  if (r.reopen) ui.open = [];
  ui.picked = ui.picked.filter(id => library.get(id));
  const h = "#" + toHash(st);
  if (h !== location.hash) history[push ? "pushState" : "replaceState"](null, "", h);
  render();
}
addEventListener("popstate", () => { st = shelfArr.tidy(fromHash(location.hash), shelves()); render(); });

// ---------- toast ----------
const toastEl = $("#toast");
let toastT = 0;
function toast(msg, ok = true) {
  if (!msg) return;
  // an open book or sheet covers the rest of the page, so the message goes inside it, where Undo can be pressed
  const over = [...document.querySelectorAll("dialog:modal")].pop() || document.body;
  if (toastEl.parentNode !== over) over.append(toastEl);
  toastEl.innerHTML = `<span>${esc(msg)}</span>${ok && library.canUndo() ? `<button type="button" data-undo>Undo</button>` : ""}`;
  toastEl.className = "toast show" + (ok ? "" : " bad");
  clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove("show"), 5200);
}
document.addEventListener("close", e => { if (e.target.contains(toastEl)) document.body.append(toastEl); }, true);
toastEl.addEventListener("click", e => { if (e.target.closest("[data-undo]")) { toastEl.classList.remove("show"); if (library.undo()) setTimeout(() => toast("Undone.", false), 50); } });
function banner(msg) { const b = $("#banner"); b.textContent = msg; b.hidden = false; }

// ---------- the public site: sample library or your own ----------
// "Bring your own" goes to the visitor's own library and opens the import sheet; a visitor who has none yet gets an
// empty one first. An existing library is never replaced. Nothing leaves the browser.
// from the sample's banner a new library opens on its start page (a name, and three ways to begin); asked for by name, on the import sheet
function startOwn(sheet = true) {
  try { startOwnLibrary(localStorage); } catch {}
  if (sheet) prefs.set("import", true);
  location.href = location.pathname;
}
if (isSample) {
  const b = $("#banner");
  b.innerHTML = `${SITE.public && !askSample ? "<b>Lucubra: your books, on shelves you can walk along.</b> " : ""}This is ${esc(SITE.owner)}'s library; changes aren't saved.
    <span class="bgo"><button type="button" class="pub-btn" data-pub-own>${askSample ? "Back to my library" : "Bring your own library"}</button>${SITE.public ? ` <a class="fb" href="${SITE.feedback}" target="_blank" rel="noopener">Feedback on GitHub</a>` : ""}</span>`;
  b.hidden = false;
  b.querySelector("[data-pub-own]").onclick = () => (askSample ? (location.href = location.pathname) : startOwn(false));
}

// feedback (public site only): in the sample's banner above, at the foot of the page, and in Find
if (SITE.public) {
  const f = $("#feedback");
  f.innerHTML = `Something broken or missing? <a href="${SITE.feedback}" target="_blank" rel="noopener">Send feedback on GitHub</a>. It's public there, and you need a free GitHub account.`;
  f.hidden = false;
}

// the swap button (public site only), left of Find: from your own library to the owner's shelves, and back again
if (SITE.public && (!isSample || askSample)) {
  const sw = $("#swap");
  sw.textContent = askSample ? "My shelves" : "Author's shelves";
  sw.dataset.cue = "Visit";
  sw.title = askSample ? "Back to your own library" : `Look around ${SITE.owner}'s library; yours stays as it is`;
  sw.onclick = () => (location.href = location.pathname + (askSample ? "" : "?sample"));
  sw.hidden = false;
}

// ---------- views, reader, triage ----------
const stage = $("#stage");
const views = createViews({ covers, onOpen: (id, el) => openBook(id, el), name: () => prefs.get("name") || "" });
// a shelf's divider (or its "Take them out" button) tucks its books away, or brings them back (st.fold, part of the view)
stage.addEventListener("click", e => {
  const d = e.target.closest("[data-fold]"); if (!d) return;
  arrangeShelves({ tuck: d.dataset.fold }, { push: false });
});
const anchorFor = id => stage.querySelector(`[data-book="${CSS.escape(id)}"]`);
const reader = createReader({ library, covers, tasteFor: taste, sound, timer, toast, anchorFor, prefs });
const triage = createTriage({ library, covers, tasteFor: taste, sound, toast });
function openBook(id, el, opts) { reader.open(id, el && el.isConnected ? el : null, opts); }

// ---------- the sentence ----------
const tok = (f, text, removable) => `<span class="tw"><button type="button" class="tok" data-f="${f}" aria-haspopup="true" aria-expanded="false" data-cue="Change">${esc(text)}</button>${removable ? `<button type="button" class="x" data-clear="${f}" aria-label="Remove ${esc(text)}" data-cue="Remove">×</button>` : ""}</span>`;
const phraseOf = (f, v) => phrase(f, v, library.all());
let lastCount = 0;
function sentence(r) {
  const parts = [tok("s", phraseOf("s", st.s)), st.c ? tok("c", phraseOf("c", st.c), true) : tok("c", FACETS.c.any)];
  for (const f of OPTIONAL) if (st[f]) parts.push(tok(f, phraseOf(f, st[f]), true));
  const more = OPTIONAL.some(f => !st[f]);
  $("#query").innerHTML = `<span class="lead">Show me</span> ${parts.join(" ")}${more ? ` <button type="button" class="narrow" data-f="narrow" aria-expanded="false" data-cue="Add">+ narrow it</button>` : ""}<span class="br"></span>
    <span class="how">${st.v === "time" ? "" : `${tok("g", (GROUPS[st.g]?.[0] || GROUPS.none[0]) + (topList().length ? `, ${and(topList())} first` : ""))},`} ${tok("o", sortOf(st).phrase)}, ${tok("cb", covers.codes.MODES[st.cb || "shelf"].phrase)}.</span>
    <span class="count"><b id="n">${lastCount}</b> book${r.total === 1 ? "" : "s"}</span>`;
  const n = $("#n"), from = lastCount, to = r.total, t0 = performance.now();
  lastCount = to;
  (function roll(t) { const k = Math.min(1, (t - t0) / 500); n.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(roll); })(t0);
}

// ---------- the popover menus ----------
const pop = $("#pop");
let popFor = null, result = null;
function closePop() { pop.hidden = true; pop.style.position = ""; popFor = null; finYear = null; liftToast(); document.querySelectorAll("[aria-expanded=true]").forEach(b => b.setAttribute("aria-expanded", "false")); }
function place(anchor) {
  const r = anchor.getBoundingClientRect();
  pop.hidden = false;
  const w = pop.offsetWidth;
  pop.style.left = Math.max(10, Math.min(innerWidth - w - 10, r.left)) + scrollX + "px";
  const h = pop.offsetHeight, below = r.bottom + 10 + h <= innerHeight || r.top - h - 10 < 0;
  pop.style.top = (below ? r.bottom + 10 : r.top - h - 10) + scrollY + "px";
  anchor.setAttribute("aria-expanded", "true");
}
// Finished: a grid of the years that have books, then the months of one of them (the year last picked, or the year panel's)
let finYear = null;
function finMenu() {
  const { c, opts } = result.counts.fin, on = vals("fin", st.fin), n = v => c[v] || 0;
  const years = [...new Set([...opts.map(([v]) => v), ...on].filter(v => v !== "none").map(v => v.slice(0, 4)))].sort().reverse();
  const y = [finYear, on.filter(v => v !== "none").pop()?.slice(0, 4), String(yv), years[0]].find(v => years.includes(v));
  const cell = (v, text, state) => `<button type="button" data-pick="${v}" aria-pressed="${state}"${n(v) || state !== false ? "" : " disabled"}>${text}<small>${n(v) || ""}</small></button>`;
  const yearState = v => on.includes(v) ? true : on.some(x => x.startsWith(v + "-")) ? "mixed" : false;
  const row = (v, text) => `<button type="button" class="opt" data-pick="${v}" aria-pressed="${v ? on.includes(v) : !on.length}"><span>${text}</span><small>${n(v)}</small></button>`;
  return `<div class="finm">${row("", "Any time")}
    ${y ? `<p class="ph">Pick one or more years</p><div class="fp-grid" role="group" aria-label="Year">${years.map(v => cell(v, v, yearState(v))).join("")}</div>
      <p class="ph">Or just some months of ${y}</p><div class="fp-grid" role="group" aria-label="Months of ${y}">${MONTHS_SHORT.map((m, i) => { const v = `${y}-${String(i + 1).padStart(2, "0")}`; return cell(v, m, on.includes(v)); }).join("")}</div>
      ${n(y + "-00") || on.includes(y + "-00") ? row(y + "-00", `${y}, month not set`) : ""}` : `<p class="hint">None of these books has a finish date.</p><button type="button" class="btn ink" data-finread>Look in the books I've read</button>`}
    ${n("none") || on.includes("none") ? row("none", "No finish date yet") : ""}</div>`;
}
const HOSTS = ["#fbar", "#yside", "#query"]; // where a filter's menu can be opened from
function openPop(f, anchor, year = null) {
  closePop(); popFor = f; finYear = year;
  let html = "";
  if (f === "narrow") {
    html = `<p class="ph">Narrow it by</p>${OPTIONAL.filter(k => !st[k]).map(k => `<button type="button" class="opt" data-narrow="${k}"><span>${esc(FACETS[k].label)}</span></button>`).join("")}`;
  } else if (f === "q") {
    html = `<form data-qform><label class="ph" for="qin">Books containing these words</label><input id="qin" value="${esc(st.q || "")}" placeholder="Title, author, series or your notes" autocomplete="off"><div class="row"><button class="btn ink">Show them</button></div></form>`;
  } else if (f === "cb") {
    html = `<p class="ph">Colour the bindings by</p><div class="opts">${Object.entries(covers.codes.MODES).map(([k, M]) => {
      const sw = covers.codes.legend(result.items, k).slice(0, 8).map(l => `<i style="background:${l.colour}"></i>`).join("");
      return `<button type="button" class="opt cbopt" data-pick="${k}" aria-pressed="${(st.cb || "shelf") === k}"><span>${esc(M.label)}</span><span class="sws">${sw}</span></button>`;
    }).join("")}</div>`;
  } else if (f === "o") {
    const so = sortOf(st);
    html = `<div class="sdir" role="group" aria-label="Order"><button type="button" data-od="" aria-pressed="${!so.rev}">${esc(cap1(SORTS[so.key][0]))}</button><button type="button" data-od="r" aria-pressed="${so.rev}">${esc(cap1(SORTS[so.key][2]))}</button></div>
      <p class="ph">Sort by</p><div class="opts">${SORT_KEYS.map(k => `<button type="button" class="opt" data-pick="${k}" aria-pressed="${so.key === k}"><span>${esc(cap1(SORTS[k][so.key === k && so.rev ? 2 : 0]))}</span></button>`).join("")}</div>`;
  } else if (f === "g") {
    html = `<div class="opts">${Object.entries(GROUPS).map(([k, [l]]) => `<button type="button" class="opt" data-pick="${k}" aria-pressed="${st.g === k}"><span>${esc(l)}</span></button>`).join("")}</div>`;
  } else if (f === "fin") {
    html = finMenu();
  } else {
    const F = FACETS[f], { c, opts } = result.counts[f], on = vals(f, st[f]), multi = MULTI.has(f), name = o => F.anyLabel ? o[2] : o[1];
    html = `${opts.length > 9 ? `<input class="ps" placeholder="${esc(findWords(f))}" aria-label="Filter the choices" autocomplete="off">` : ""}${multi ? `<p class="ph">Pick one or more</p>` : ""}<div class="opts${multi ? " multi" : ""}">
      ${f === "s" ? "" : `<button type="button" class="opt" data-pick="" aria-pressed="${!st[f]}"><span>${esc(F.anyLabel || F.any || "any")}</span><small>${c[""]}</small></button>`}
      ${opts.map(o => `<button type="button" class="opt" data-pick="${esc(o[0])}" aria-pressed="${on.includes(o[0])}" data-k="${esc(norm(name(o)))}"><span>${f === "c" ? `<i class="clo" style="--c:${clothOf(o[0])}" aria-hidden="true"></i>` : ""}${esc(name(o))}</span><small>${c[o[0]]}</small></button>`).join("")}</div>`;
  }
  pop.innerHTML = html;
  place(anchor);
  (pop.querySelector("input") || pop.querySelector("[aria-pressed=true]") || pop.querySelector("button"))?.focus();
}
pop.addEventListener("input", e => {
  if (!e.target.matches(".ps")) return;
  const q = norm(e.target.value).trim();
  pop.querySelectorAll(".opt[data-k]").forEach(o => { o.hidden = !!q && !o.dataset.k.includes(q); });
});
pop.addEventListener("click", e => {
  const fy = e.target.closest("[data-fy]");
  if (fy) { fin.y = +fy.dataset.fy; if (fin.y === new Date().getFullYear() && +fin.m > new Date().getMonth() + 1) fin.m = ""; renderFinish(); return (pop.querySelector("[data-fm][aria-pressed=true]") || pop.querySelector("[data-fm]:not([disabled])"))?.focus(); }
  const fm = e.target.closest("[data-fm]");
  if (fm) return saveFinish(fm.dataset.fm);
  if (e.target.closest("[data-fyear]")) return saveFinish("");
  const fpg = e.target.closest("[data-fpage]");
  if (fpg) { fin.from += +fpg.dataset.fpage; renderFinish(); return pop.querySelector(`[data-fpage="${fpg.dataset.fpage}"]:not([disabled])`)?.focus() || pop.querySelector("[data-fy]")?.focus(); }
  if (e.target.closest("[data-fclear]")) { const r = library.act("finished", finIds.length === 1 ? finIds[0] : finIds, { date: null }); closePop(); return toast(r.message, r.ok); }
  const od = e.target.closest("[data-od]");
  if (od) { const a = document.querySelector('#fbar [data-f="o"][aria-expanded=true]') ? "#fbar" : "#query"; setState({ od: od.dataset.od }); return openPop("o", document.querySelector(`${a} [data-f="o"]`)); }
  const la = e.target.closest("[data-logact]");
  if (la) { const r = library.act(la.dataset.logact, la.dataset.id); closePop(); return toast(r.message, r.ok); }
  if (e.target.closest("[data-finread]")) { const h = HOSTS.find(h => document.querySelector(`${h} [data-f="fin"][aria-expanded=true]`)) || "#fbar"; setState({ s: "read", fin: "" }); return openPop("fin", document.querySelector(`${h} [data-f="fin"]`) || $('#fbar [data-f="fin"]') || $("#fbar .fp")); }
  const t = e.target.closest("[data-pick],[data-narrow],[data-logopen],[data-step2]");
  if (!t) return;
  if (t.dataset.narrow) return openPop(t.dataset.narrow, $("#query .narrow"));
  if (t.dataset.pick != null) {
    const f = popFor;
    if (MULTI.has(f) && t.dataset.pick !== "") { // several can be ticked: keep the menu open where it was
      const q = pop.querySelector(".ps")?.value || "", top = pop.scrollTop, host = HOSTS.find(h => document.querySelector(`${h} [data-f="${f}"][aria-expanded=true]`)) || "#query";
      if (f === "fin" && t.dataset.pick !== "none") finYear = t.dataset.pick.slice(0, 4);
      const yr = finYear; setState({ [f]: toggle(f, st[f], t.dataset.pick) });
      const a = document.querySelector(`${host} [data-f="${f}"]`) || document.querySelector(`#fbar [data-f="${f}"]`); if (!a) return closePop();
      openPop(f, a, yr); pop.scrollTop = top;
      const ps = pop.querySelector(".ps"); if (ps && q) { ps.value = q; ps.dispatchEvent(new Event("input", { bubbles: true })); }
      pop.querySelector(`[data-pick="${CSS.escape(t.dataset.pick)}"]`)?.focus();
      return;
    }
    closePop(); return setState({ [f]: t.dataset.pick, ...(f === "o" ? { od: "" } : {}) });
  }
  if (t.dataset.step2) { const i = pop.querySelector("#qlog"); i.value = Math.max(0, (+i.value || 0) + +t.dataset.step2); return; }
  if (t.dataset.logopen) { closePop(); return openBook(t.dataset.logopen, null, { page: 1 }); }
});
pop.addEventListener("submit", e => {
  e.preventDefault();
  if (e.target.matches("[data-qform]")) { const v = pop.querySelector("#qin").value.trim(); closePop(); setState({ q: v }); }
  if (e.target.matches("[data-logform]")) { const id = e.target.dataset.logform, r = library.act("log", id, { page: +pop.querySelector("#qlog").value || 0 }); toast(r.message, r.ok); closePop(); }
});
pop.addEventListener("keydown", e => {
  if (e.key === "Escape" && popFor === "own-copies") { closePop(); return $("#bulk [data-bulkown]")?.focus(); }
  if (e.key === "Escape") { const from = [...document.querySelectorAll(`[data-f="${popFor}"]`)].filter(b => b.offsetParent), back = from.find(b => b.getAttribute("aria-expanded") === "true" && !b.closest("#fbar")) || from[0]; closePop(); back?.focus(); }
  if (e.key.startsWith("Arrow") && pop.querySelector(".fp-grid") && !e.target.matches("input")) return gridKeys(e);
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    const os = [...pop.querySelectorAll(".opt:not([hidden])")], i = os.indexOf(document.activeElement);
    os[Math.max(0, Math.min(os.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))]?.focus(); e.preventDefault();
  }
  if (e.key === "Enter" && e.target.matches(".ps")) { pop.querySelector(".opt:not([hidden])")?.click(); e.preventDefault(); }
});
// left and right go to the next button, up and down to the nearest one in the row above or below
function gridKeys(e) {
  const bs = [...pop.querySelectorAll("button:not([disabled])")], at = document.activeElement, i = bs.indexOf(at); if (i < 0) return;
  e.preventDefault();
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") return bs[i + (e.key === "ArrowRight" ? 1 : -1)]?.focus();
  const mid = b => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, [x, y] = mid(at), down = e.key === "ArrowDown" ? 1 : -1;
  bs.map(b => [b, ...mid(b)]).filter(([, , by]) => (by - y) * down > 8).sort((a, b) => Math.abs(a[2] - y) * 4 + Math.abs(a[1] - x) - Math.abs(b[2] - y) * 4 - Math.abs(b[1] - x))[0]?.[0].focus();
}
addEventListener("pointerdown", e => {
  if (!pop.hidden && !pop.contains(e.target) && !e.target.closest(".tok,.narrow,.dk,.fp,.yrpick,[data-log],[data-fin],[data-bulkfin],[data-bulkown]") && !(popFor === "own-copies" && e.target.closest(".toast"))) closePop(); // its message has the Undo: closing first would move it away from the pointer
  if (!fpanelEl.hidden && !fpanelEl.contains(e.target) && !e.target.closest("#fbar,#pop,dialog,.toast")) closePanel();
});
$("#query").addEventListener("click", e => {
  const x = e.target.closest("[data-clear]");
  if (x) return setState({ [x.dataset.clear]: "" });
  const t = e.target.closest("[data-f]");
  if (t) popFor === t.dataset.f ? closePop() : openPop(t.dataset.f, t);
});

// ---------- when you finished a book (one, or several chosen) ----------
let finIds = [], fin = null; // fin: { y, m, from }: the year and month picked so far, and the first year on the grid
function openFinish(ids, anchor) {
  closePop(); finIds = ids; popFor = "finish";
  const bs = ids.map(id => library.get(id)).filter(Boolean), one = bs.length === 1 ? bs[0] : null;
  const cur = one ? (ownFinish(one) || "") : "", Yn = new Date().getFullYear();
  const y = /^\d{4}/.test(cur) ? +cur.slice(0, 4) : null;
  // pages of twelve years end on this year; open on the page holding the saved year
  fin = { y, m: cur.slice(5, 7) || "", from: Yn - 11 - 12 * Math.floor(Math.max(0, Yn - (y ?? Yn)) / 12), cur, one, clear: bs.some(b => b.finishedDate) };
  renderFinish(); place(anchor);
  (pop.querySelector("[data-fy][aria-pressed=true]") || pop.querySelector(`[data-fy="${Yn}"]`) || pop.querySelector("[data-fy]")).focus();
}
// the pop-up: a grid of twelve years (arrows page back and forth), then a grid of months; picking a month saves
function renderFinish() {
  const { y, m, from, cur, one } = fin, Yn = new Date().getFullYear(), Mn = new Date().getMonth() + 1;
  const years = Array.from({ length: 12 }, (_, i) => from + i);
  pop.innerHTML = `<div class="fpick"><p class="ph">${one ? `When did you finish “${esc(one.title)}”?` : `When did you finish these ${finIds.length} books?`}</p>
    <div class="fp-nav"><button type="button" class="rnd" data-fpage="-12" aria-label="Earlier years">‹</button><span>${from} to ${from + 11}</span>
      <button type="button" class="rnd" data-fpage="12" aria-label="Later years"${from + 11 >= Yn ? " disabled" : ""}>›</button></div>
    <div class="fp-grid" role="group" aria-label="Year">${years.map(v => `<button type="button" data-fy="${v}" aria-pressed="${v === y}"${v > Yn ? " disabled" : ""}>${v}</button>`).join("")}</div>
    <div class="fp-grid fp-m" role="group" aria-label="Month">${MONTHS_SHORT.map((n, i) => { const mm = String(i + 1).padStart(2, "0"); return `<button type="button" data-fm="${mm}" aria-pressed="${y != null && mm === m}"${y == null || (y === Yn && i + 1 > Mn) ? " disabled" : ""}>${n}</button>`; }).join("")}</div>
    <p class="hint">${y == null ? "Pick the year first." : `Pick the month to save, or save ${y} on its own if you're not sure.`}${cur ? ` Now: ${esc(fmtFinished(cur))}.` : ""}</p>
    <div class="row">${y != null ? `<button type="button" class="btn ink" data-fyear>Save ${y}, month not sure</button>` : ""}${fin.clear ? `<button type="button" class="btn ghost" data-fclear>Clear the date</button>` : ""}</div></div>`;
}
function saveFinish(m) {
  if (fin.y == null) return;
  const date = finishDate(fin.y, m, fin.one?.finishedDate);
  const r = library.act("finished", finIds.length === 1 ? finIds[0] : finIds, { date });
  closePop(); toast(r.message, r.ok);
}

// ---------- saved views (the presets and the rules: js/state.js; yours are kept in this browser) ----------
const usePreset = i => setState(applyPreset(st, i, shelves()), { whole: true });
const useMine = i => setState(shelfArr.tidy(fromHash(mine()[i].h), shelves()), { whole: true });
const mine = () => prefs.get("views") || [];
const saveMine = v => prefs.set("views", v);
let naming = false;
function presets() {
  const my = mine(), is = whichView(st, my), known = is.known;
  $("#presets").innerHTML = PRESETS.map(([n], i) => `<button type="button" class="pre" data-pre="${i}" aria-pressed="${is.preset === i}">${esc(n)}</button>`).join("")
    + my.map((p, i) => `<span class="tw"><button type="button" class="pre mine" data-my="${i}" aria-pressed="${is.mine === i}">${esc(p.n)}</button><button type="button" class="x" data-unmy="${i}" aria-label="Forget ${esc(p.n)}">×</button></span>`).join("")
    + (naming ? `<form class="namer" data-namer><label class="sr" for="vn">Name this view</label><input id="vn" placeholder="Name this view" maxlength="40" autocomplete="off"><button class="btn ink">Save</button></form>`
      : known ? "" : `<button type="button" class="pre add" data-name>Save this view</button>`);
  if (naming) $("#vn").focus();
}
$("#presets").addEventListener("click", e => {
  const t = e.target.closest("[data-pre],[data-my],[data-unmy],[data-name]"); if (!t) return;
  if (t.dataset.pre) return usePreset(+t.dataset.pre);
  if (t.dataset.my) return useMine(+t.dataset.my);
  if (t.dataset.unmy) { const m = mine(); m.splice(+t.dataset.unmy, 1); saveMine(m); return presets(); }
  if ("name" in t.dataset) { naming = true; presets(); }
});
$("#presets").addEventListener("submit", e => {
  e.preventDefault(); const n = $("#vn").value.trim(); naming = false;
  if (n) { saveMine([...mine(), { n, h: toHash(st) }]); toast(`Saved “${n}”`, false); }
  presets();
});
$("#presets").addEventListener("keydown", e => { if (e.key === "Escape" && naming) { naming = false; presets(); } });

// ---------- rooms: a whole look, each with its own way of showing the books ----------
const roomOf = () => roomFor(st);
function roomSwitch() {
  $("#roomsw").innerHTML = Object.entries(ROOMS).map(([k, R]) => `<button type="button" data-room="${k}" aria-pressed="${roomOf() === k}" data-cue="${R.name}" data-cue-small><i class="rg rg-${k}" aria-hidden="true"></i><span>${R.name}</span></button>`).join("");
}
$("#roomsw").addEventListener("click", e => {
  const b = e.target.closest("[data-room]"); if (!b || b.dataset.room === roomOf()) return;
  const go = () => { setState({ th: b.dataset.room === "library" ? "" : b.dataset.room, v: "shelf" }); sound.play("page"); };
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return go();
  const r = b.getBoundingClientRect();
  document.documentElement.style.setProperty("--vx", r.left + r.width / 2 + "px");
  document.documentElement.style.setProperty("--vy", r.top + r.height / 2 + "px");
  document.startViewTransition(go);
});

// ---------- view switcher and view tools ----------
function tools() {
  const label = k => (k === "shelf" ? ROOMS[roomOf()].view : VIEWS[k]);
  $("#tools").innerHTML = `<div class="seg" role="group" aria-label="Lay the books out as">${Object.keys(VIEWS).map((k, i) => `<button type="button" data-v="${k}" aria-pressed="${st.v === k}" title="${label(k)} (key ${i + 1})">${label(k)}</button>`).join("")}</div>
    ${st.v === "shelf" && roomOf() === "library" ? `<div class="seg small" role="group" aria-label="Arrange the books">${[["", "One bookcase"], ["labels", "Labelled shelves"], ["stacks", "In stacks"]].map(([k, l]) => `<button type="button" data-ar="${k}" aria-pressed="${(st.ar || "") === k}">${l}</button>`).join("")}</div>` : ""}
    ${st.v === "covers" ? `<label class="sz">Cover size <input type="range" id="csz" min="110" max="300" step="2" value="${ui.size}"></label>` : ""}
    ${st.v === "time" ? `<div class="seg small" role="group" aria-label="Place the books by">${[["", "Year written"], ["finished", "Date I finished"]].map(([k, l]) => `<button type="button" data-ax="${k}" aria-pressed="${(st.ax || "") === k}">${l}</button>`).join("")}</div>` : ""}
    ${SITE.public ? "" : `<div class="seg small" role="group" aria-label="Book covers">${[["", "Lettered covers"], ["pics", "Cover pictures"]].map(([k, l]) => `<button type="button" data-cv="${k}" aria-pressed="${(st.cv || "") === k}" title="${k ? "Pictures from Wikipedia where there is one" : "Every cover drawn in cloth with its title"}">${l}</button>`).join("")}</div>`}
    ${st.v === "index" ? `<button type="button" class="pre" data-sel aria-pressed="${ui.selecting}">${ui.selecting ? "Done choosing" : "Choose several"}</button>` : ""}`;
}
$("#tools").addEventListener("click", e => {
  const t = e.target.closest("[data-v],[data-ax],[data-sel],[data-ar],[data-cv]"); if (!t) return;
  if (t.dataset.cv != null) return setState({ cv: t.dataset.cv }, { push: false });
  if (t.dataset.ar != null) return setState({ ar: t.dataset.ar });
  if (t.dataset.v) { ui.selecting = false; return setState({ v: t.dataset.v }); }
  if (t.dataset.ax != null) return setState({ ax: t.dataset.ax });
  if ("sel" in t.dataset) { ui.selecting = !ui.selecting; ui.picked = []; keepUI(); render(); }
});
$("#tools").addEventListener("input", e => { if (e.target.id === "csz") { ui.size = +e.target.value; stage.querySelectorAll(".wall").forEach(w => w.style.setProperty("--cs", ui.size + "px")); keepUI(); } });

// ---------- the key: what the colours and spine marks mean ----------
// Hover a key to light those books; click to pin it; a pinned colour offers to show only those books.
const keyEl = $("#key");
let keyPin = null; // { kind: "c" | "m", key }
const MARK_ART = {
  read: `<i class="ks s-read"></i>`, reading: `<i class="ks s-reading"><i class="m-prog" style="--p:40%"></i></i>`, next: `<i class="ks s-to-read"><i class="m-band"></i></i>`,
  wish: `<i class="ks s-recommended"></i>`, dropped: `<i class="ks s-dropped"><i class="m-band m-torn"></i></i>`, stars: `<i class="ks"><i class="m-stars" style="--n:4"></i></i>`, series: `<i class="ks"><i class="m-no">3</i></i>`,
  fav: `<i class="ks"><i class="m-fav">✦</i></i>`, old: `<i class="ks e-old"></i>`, classic: `<i class="ks e-classic"><i class="lbl"></i></i>`, print: `<i class="ks m-print"></i>`, both: `<i class="ks m-print m-both"></i>`, digital: `<i class="ks m-digital"></i>`,
};
function keyIds(kind, k) {
  // tucked books still count, but they're put away, so there is nothing of theirs to light
  if (kind === "c") return (covers.codes.legend(result.items, st.cb).find(l => l.key === k)?.ids || []).filter(id => !result.away.has(id));
  const m = covers.codes.MARKS.find(x => x.key === k); return m ? result.items.filter(b => m.test(b) && !result.away.has(b.id)).map(b => b.id) : [];
}
function keyStrip() {
  if (!result.total) { keyEl.innerHTML = ""; return; }
  const L = covers.codes.legend(result.items, st.cb), marks = covers.codes.MARKS.filter(m => result.items.some(m.test));
  if (keyPin && !(keyPin.kind === "c" ? L.some(l => l.key === keyPin.key) : marks.some(m => m.key === keyPin.key))) keyPin = null;
  // the copies you own get a line of their own that's always there, where books are drawn as spines (covers and cards say it in words, the sky in its own key)
  const spines = ["shelf", "stack", "time"].includes(layoutOf(st)), copies = spines ? marks.filter(m => m.own) : [];
  const chip = m => `<button type="button" class="km${keyPin?.kind === "m" && keyPin.key === m.key ? " on" : ""}" data-km="${m.key}" aria-pressed="${keyPin?.kind === "m" && keyPin.key === m.key}" data-cue="${keyPin?.key === m.key ? "Unpin" : "Pin"}">${MARK_ART[m.key] || ""}<span>${esc(m.label)}</span></button>`;
  const toggleMarks = `<button type="button" class="kt" data-kt aria-expanded="${!!ui.marks}">${ui.marks ? "Hide the" : "What the"} ${copies.length ? "other " : ""}spine marks${ui.marks ? "" : " mean"}</button>`;
  const pinned = keyPin?.kind === "c" ? L.find(l => l.key === keyPin.key) : null;
  const arr = arrangeable(), top = topList(); keyEl.toggleAttribute("data-shelves", arr);
  keyEl.innerHTML = `<div class="krow" role="group" aria-label="${arr ? "Shelves: tap one to bring it to the top" : "Colours"}">${(arr ? [...L].sort((a, b) => (top.indexOf(a.key) + 1 || 1e3) - (top.indexOf(b.key) + 1 || 1e3)) : L).map(l => arr
      ? `<button type="button" class="kc${top.includes(l.key) ? " on" : ""}" data-shelf-top="${esc(l.key)}" aria-pressed="${top.includes(l.key)}" style="--k:${l.colour}">
      ${top.includes(l.key) ? `<b class="arr-n">${top.indexOf(l.key) + 1}</b>` : `<i class="sw"></i>`}<span>${esc(l.label)}</span><small>${l.n}</small></button>`
      : `<button type="button" class="kc${keyPin?.kind === "c" && keyPin.key === l.key ? " on" : ""}" data-kc="${esc(l.key)}" aria-pressed="${keyPin?.kind === "c" && keyPin.key === l.key}" data-cue="${keyPin?.key === l.key ? "Unpin" : "Pin"}" style="--k:${l.colour}">
      <i class="sw"></i><span>${esc(l.label)}</span><small>${l.n}</small></button>`).join("")}
    ${pinned?.filter && !arr ? `<button type="button" class="pre only" data-only>Show only ${esc(pinned.label.toLowerCase())}</button>` : ""}</div>
    ${ui.marks ? `<div class="krow marks" role="group" aria-label="Spine marks">${marks.filter(m => !m.own).map(chip).join("")}</div>` : ""}
    ${copies.length ? `<div class="krow marks kcopies" role="group" aria-label="Copies you own"><span class="kl">I own it</span>${copies.map(chip).join("")}${toggleMarks}</div>` : toggleMarks}`;
  views.highlight(keyPin ? keyIds(keyPin.kind, keyPin.key) : null);
}
const keyTarget = e => e.target.closest("[data-kc],[data-km]");
// pointing at a colour or a mark lights its books (shelf chips don't: a tap on one raises the shelf instead)
const keyPreview = e => { const t = keyTarget(e); if (t) views.highlight(t.dataset.kc != null ? keyIds("c", t.dataset.kc) : keyIds("m", t.dataset.km)); };
keyEl.addEventListener("pointerover", keyPreview);
keyEl.addEventListener("focusin", keyPreview);
keyEl.addEventListener("pointerleave", () => views.highlight(keyPin ? keyIds(keyPin.kind, keyPin.key) : null));
keyEl.addEventListener("click", e => {
  const tp = e.target.closest("[data-shelf-top]");
  if (tp) return arrangeShelves({ raise: tp.dataset.shelfTop });
  if (e.target.closest("[data-kt]")) { ui.marks = !ui.marks; keepUI(); return keyStrip(); }
  if (e.target.closest("[data-only]")) { const f = covers.codes.legend(result.items, st.cb).find(l => l.key === keyPin.key)?.filter; keyPin = null; return f && setState(f); }
  const t = keyTarget(e); if (!t) return;
  const kind = t.dataset.kc != null ? "c" : "m", k = t.dataset.kc ?? t.dataset.km;
  keyPin = keyPin && keyPin.kind === kind && keyPin.key === k ? null : { kind, key: k };
  keyStrip(); sound.play("slide");
});
addEventListener("keydown", e => { if (e.key === "Escape" && keyPin && !document.querySelector("dialog[open]") && pop.hidden) { keyPin = null; keyStrip(); } });

// ---------- choosing several (index view) ----------
function bulkBar() {
  const n = ui.picked.length, bar = $("#bulk");
  bar.hidden = !(ui.selecting && st.v === "index");
  if (bar.hidden) return;
  if (popFor === "own-copies") renderOwn(); // an Undo shows in the open menu
  requestAnimationFrame(liftToast);
  bar.innerHTML = `<span><b>${n}</b> chosen</span><button type="button" class="lnk" data-all>Choose all ${result.total}</button>${n ? `<button type="button" class="lnk" data-none>Clear</button>` : ""}
    <span class="grow"></span>${[["queue", "Up next"], ["wishlist", "Wishlist"], ["markRead", "Mark read"], ["drop", "Dropped"], ["dismiss", "Not for me"]].map(([a, l]) => `<button type="button" class="btn ${a === "queue" ? "ink" : "ghost"}" data-bulk="${a}" ${n ? "" : "disabled"}>${l}</button>`).join("")}
    <button type="button" class="btn ghost" data-bulkfin ${n && ui.picked.every(id => library.get(id)?.status === "read") ? "" : "disabled"} title="For books you've read">Set finish date</button>
    <button type="button" class="btn ghost" data-bulkown aria-haspopup="true" ${n ? "" : "disabled"}>Copies I own</button>`;
}
// which copies of the chosen books you own: the menu stays open, so a book can be marked both in print and as an e-book
let ownIds = [];
// messages (and their Undo) sit above the bar, and above this menu while it's open, so neither is covered
function liftToast() {
  const bar = $("#bulk"), top = popFor === "own-copies" ? pop : bar;
  if (!bar.hidden) document.body.style.setProperty("--lift", Math.round(innerHeight - top.getBoundingClientRect().top + 12) + "px");
}
function openOwn(ids, anchor) { closePop(); ownIds = ids; popFor = "own-copies"; renderOwn(); place(anchor);
  // the bar stays put when the page scrolls, so its menu does too, just above it
  pop.style.position = "fixed"; pop.style.left = parseFloat(pop.style.left) - scrollX + "px"; pop.style.top = $("#bulk").getBoundingClientRect().top - pop.offsetHeight - 10 + "px";
  renderOwn(); liftToast(); }
function renderOwn() {
  const bs = ownIds.map(id => library.get(id)).filter(Boolean), at = document.activeElement?.dataset.owncopy || "print";
  pop.innerHTML = `<p class="ph">I own ${bs.length === 1 ? `“${esc(bs[0].title)}”` : `these ${bs.length} books`} as</p><div class="opts multi">${Object.entries(COPIES).map(([k, l]) => {
    const n = bs.filter(b => (b.copies || []).includes(k)).length, all = n === bs.length;
    return `<button type="button" class="opt" data-owncopy="${k}" aria-pressed="${all ? "true" : n ? "mixed" : "false"}"><span>${l}</span><small>${all ? "All" : n ? `${n} of ${bs.length}` : "None"}</small></button>`; }).join("")}</div>`;
  pop.querySelector(`[data-owncopy="${at}"]`).focus({ preventScroll: true }); // drawn again after each change: the keyboard stays where it was
}
pop.addEventListener("click", e => {
  const t = e.target.closest("[data-owncopy]"); if (!t) return;
  const r = library.act("own", ownIds, { copy: t.dataset.owncopy, on: t.getAttribute("aria-pressed") !== "true" });
  toast(r.message, r.ok); renderOwn();
});
$("#bulk").addEventListener("click", e => {
  if (e.target.closest("[data-bulkfin]")) return openFinish([...ui.picked], e.target.closest("[data-bulkfin]"));
  const own = e.target.closest("[data-bulkown]"); if (own) return popFor === "own-copies" ? closePop() : openOwn([...ui.picked], own);
  const t = e.target.closest("[data-bulk],[data-all],[data-none]"); if (!t) return;
  if ("all" in t.dataset || "none" in t.dataset) { ui.picked = "all" in t.dataset ? result.items.map(b => b.id) : []; keepUI(); stage.querySelectorAll(".irow").forEach(r => r.classList.toggle("picked", "all" in t.dataset)); return bulkBar(); }
  const r = library.act(t.dataset.bulk, ui.picked); ui.picked = []; keepUI(); toast(r.message, r.ok);
});

// ---------- the reading-now dock ----------
function dock() {
  const R = library.all().filter(b => b.status === "reading"), run1 = timer.running(), d = $("#dock");
  const ring = b => {
    const p = b.pages ? Math.min(1, (b.currentPage || 0) / b.pages) : 0, C = 2 * Math.PI * 25;
    return `<button type="button" class="dk${run1?.id === b.id ? " lit" : ""}" data-dock="${esc(b.id)}" aria-label="${esc(b.title)}: log a page" data-cue="Log" style="${covers.paint(b)}">
      <span class="dc">${covers.front(b)}</span><svg viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="25" class="r0"/><circle cx="28" cy="28" r="25" class="r1" stroke-dasharray="${C * p} ${C}" transform="rotate(-90 28 28)"/></svg>
      ${run1?.id === b.id ? `<i class="flame"></i><b class="tm">${clock(timer.elapsed())}</b>` : ""}</button>`;
  };
  const on = R.filter(b => b.id === run1?.id);
  d.hidden = !on.length; d.innerHTML = on.map(ring).join("");
  // where the year panel has no room of its own (index.html, under 1100 px) this opens it
  const n = $("#ynow"), y = latestYear(); n.hidden = !library.all().length;
  n.innerHTML = `<button type="button" class="yopen" data-yopen aria-haspopup="dialog" aria-label="${y} in books: your months, goal and year cards"><svg viewBox="0 0 20 16" aria-hidden="true"><path d="M2 15V9M7 15V4M12 15V7M17 15V1"/></svg><b>${y}</b><span> in books</span></button>
    ${R.slice(0, 2).map(ring).join("")}${R.length > 2 ? `<button type="button" class="ymore" data-yopen aria-haspopup="dialog" aria-label="${R.length - 2} more you're reading">+${R.length - 2}</button>` : ""}`;
}
setInterval(() => { const t = $("#dock .tm"); if (t) t.textContent = clock(timer.elapsed()); }, 1000);
for (const el of [$("#dock"), $("#ynow")]) el.addEventListener("click", e => { const t = e.target.closest("[data-dock],[data-yopen]"); if (t) "yopen" in t.dataset ? openYear() : logPop(library.get(t.dataset.dock), t); });
function logPop(b, t) {
  if (popFor === "log" + b.id) return closePop();
  closePop(); popFor = "log" + b.id;
  pop.innerHTML = `<form data-logform="${esc(b.id)}"><p class="ph">${esc(b.title)}</p><div class="qlog"><button type="button" data-step2="-1" aria-label="Back one page">−</button>
    <label class="sr" for="qlog">Page you're on</label><input id="qlog" type="number" min="0" value="${b.currentPage || 0}"><button type="button" data-step2="10" aria-label="Forward ten pages">+10</button></div>
    <p class="hint">${b.pages ? `of ${b.pages} pages` : ""}</p><div class="row"><button class="btn ink">Log this page</button><button type="button" class="btn ghost" data-logopen="${esc(b.id)}">Open the book</button></div>
    <div class="row lpx"><button type="button" class="lnk" data-logact="putDown" data-id="${esc(b.id)}">Put it down for now</button>${b.beforeStart ? `<button type="button" class="lnk" data-logact="unstart" data-id="${esc(b.id)}">Started by mistake</button>` : ""}</div></form>`;
  const r = t.getBoundingClientRect();
  pop.hidden = false;
  pop.style.left = Math.max(10, r.left) + scrollX + "px";
  pop.style.top = r.top + scrollY - pop.offsetHeight - 12 + "px";
  if (pop.offsetHeight > r.top - 10) pop.style.top = r.bottom + scrollY + 10 + "px";
  if (r.left + pop.offsetWidth > innerWidth - 10) pop.style.left = innerWidth - pop.offsetWidth - 10 + scrollX + "px";
  pop.querySelector("#qlog").select();
}

// ---------- sheets: the diary and the acquisitions desk ----------
const sheet = $("#sheet"), sheetBody = $("#sheet-body"), sheetUI = {};
let sheetKind = null;
function openSheet(kind) {
  if (kind === "import" && isSample) return startOwn(); // never import into the sample
  sheetKind = kind;
  const ctx = { library, covers, tasteFor: taste, ui: sheetUI, toast, rerender: () => openSheet(kind), onOpen: openBook, onShelved, prefs, stacks };
  if (kind === "profile") profile.render(sheetBody);
  else if (kind === "name") sheetBody.innerHTML = nameEntry();
  else if (kind === "import") importer.render(sheetBody);
  else if (kind === "gaps") gaps.render(sheetBody); else (kind === "diary" ? diary : acquire)(sheetBody, ctx);
  if (!sheet.open) sheet.showModal();
}
sheet.addEventListener("click", e => {
  if (e.target === sheet || e.target.closest("[data-shut]")) return sheet.close();
  if (e.target.closest("[data-goto-import]")) return openSheet("import");
  const b = e.target.closest("[data-book]");
  if (b) { sheet.close(); openBook(b.dataset.book, null); }
});
sheet.addEventListener("close", () => { sheetKind = null; });
function onShelved(id) {
  const b = library.get(id);
  sheet.close();
  setState({ s: ["recommended", "to-read", "reading", "dropped"].includes(b.status) ? b.status : "read", c: b.category, g: "none", o: "title", v: st.v === "time" ? "shelf" : st.v }, { fresh: true });
  setTimeout(() => { const el = anchorFor(id); if (el) { el.scrollIntoView({ block: "center", behavior: "smooth" }); face(el); el.classList.add("arrive", "glow"); setTimeout(() => el.classList.remove("glow"), 2600); sound.play("thud"); } }, 250);
}

// ---------- a copy of your library to keep (both halves in one file) ----------
async function downloadLibrary() {
  const name = prefs.get("name"), what = `${library.all().length} book${library.all().length === 1 ? "" : "s"}`, as = `my-library-${today()}.json`;
  const text = JSON.stringify({ ...src.snapshot(library.all()), ...(name ? { name } : {}) }, null, 1);
  const kept = () => { prefs.set("copied", today()); prefs.remove("since"); prefs.remove("later"); nudge(); };
  // an app on an iPhone's home screen has no downloads: its Share menu saves the file (Save to Files)
  if (install?.ios && inApp()) {
    const file = new File([text], as, { type: "application/json" });
    if (navigator.canShare?.({ files: [file] })) try { await navigator.share({ files: [file] }); kept(); return toast(`Saved a copy of ${what}`, false); } catch (e) { if (e.name === "AbortError") return; }
  }
  try { if (!(await saveFile(new Blob([text], { type: "application/json" }), as))) return; } // you backed out
  catch { return toast("The copy couldn't be saved. Try another folder.", false); }
  kept();
  toast(native ? `Saved a copy of ${what}` : `Downloaded ${what}`, false);
}

// ---------- your profile: a name, copies of your library, and the app (profile.js, install.js) ----------
const install = SITE.public ? createInstall({ onChange: () => { if (sheetKind === "profile" && !sheetBody.contains(document.activeElement?.closest("input"))) openSheet("profile"); } }) : null;
const profile = createProfile({ library, prefs, install, onName: setName, onDownload: downloadLibrary, onRestore: () => openSheet("import") });
function setName(name) {
  prefs.set("name", name || null); me();
  if (library.all().length) render(); // the bookcase carries it
}
function me() {
  const b = $("#me"), name = prefs.get("name") || "";
  b.hidden = isSample;
  b.innerHTML = name ? esc([...name][0].toUpperCase()) : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="8.2" r="3.7"/><path d="M4.8 20c.6-4 3.5-6 7.2-6s6.6 2 7.2 6" stroke-linecap="round"/></svg>`;
  b.title = `${name ? whose(name) : "Your"} profile: name, copies${install ? ", the app" : ""}`; b.setAttribute("aria-label", b.title);
}
$("#me").onclick = () => openSheet("profile");
me();
// keep the site on this device for reading without internet, once it's somebody's own (looking around the sample saves nothing)
if (install && (!isSample || inApp())) install.keepOffline();
// the only copy of the library is in this browser, so now and then: time for a copy? (profile.js, copyDue)
function nudge() {
  const due = !isSample && library.all().length > 0 && copyDue({ copied: prefs.get("copied"), since: prefs.get("since"), snoozed: prefs.get("later"), today: today() });
  let b = $("#copy-nudge");
  if (!due) return b?.remove();
  if (b) return;
  const day = prefs.get("copied");
  b = Object.assign(document.createElement("p"), { id: "copy-nudge", className: "banner" });
  b.innerHTML = `Your books are only in ${HERE}. ${day ? `Your last copy is from ${fmtFinished(day)}, and you've changed things since.` : "Download a copy, so you can bring them back if it's ever cleared."}
    <span class="bgo"><button type="button" class="pub-btn" data-n="down">Download a copy</button><button type="button" class="pub-btn" data-n="later">Not now</button></span>`;
  b.onclick = e => { const k = e.target.closest("[data-n]")?.dataset.n; if (k === "down") downloadLibrary(); else if (k === "later") { prefs.set("later", today()); nudge(); } };
  $("#banner").after(b);
}
nudge();

// ---------- pick for me ----------
async function pickForMe() {
  // never a book you've tucked away
  let pool = result.items.filter(b => (b.status === "to-read" || b.status === "recommended") && !result.away.has(b.id));
  if (pool.length < 5) { setState({ s: "pile", g: "shelf", o: "smart", v: "shelf" }, { fresh: true }); pool = result.items; }
  const scored = pool.map(b => ({ b, ...taste(b) })).sort((a, c) => c.score - a.score).slice(0, 40), choice = pickWeighted(scored);
  if (st.v !== "shelf") setState({ v: "shelf" });
  if (roomOf() !== "library") {
    await new Promise(r => setTimeout(r, 120));
    const el = views.find(choice.b.id);
    views.highlight([choice.b.id]); el?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    toast(choice.why, true);
    await new Promise(r => setTimeout(r, 1300));
    views.highlight(null); return openBook(choice.b.id, el);
  }
  const g = result.groups.find(x => x.books.includes(choice.b));
  if (g && !ui.open.includes(g.label || "_")) { ui.open.push(g.label || "_"); render(); }
  await new Promise(r => setTimeout(r, 80));
  views.find(choice.b.id)?.scrollIntoView({ block: "center", behavior: "smooth" });
  await new Promise(r => setTimeout(r, 500));
  const ids = [...stage.querySelectorAll(".bk")].filter(x => { const r = x.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }).map(x => x.dataset.book);
  const el = await views.spotlight(ids, choice.b.id);
  toast(choice.why, true);
  await new Promise(r => setTimeout(r, 900));
  openBook(choice.b.id, el);
}

// ---------- clicks on books and rows ----------
stage.addEventListener("click", e => {
  const d = e.target.closest("[data-drop]");
  if (d) return setState({ [d.dataset.drop]: "" });
  const more = e.target.closest("[data-more]");
  if (more) { ui.open.push(more.dataset.more); keepUI(); return render(); }
  const fin = e.target.closest("[data-fin]");
  if (fin) { const id = fin.closest("[data-book]").dataset.book; return popFor === "finish" && finIds[0] === id ? closePop() : openFinish([id], fin); }
  const so = e.target.closest("[data-sort]");
  if (so) { const k = so.dataset.sort, cur = sortOf(st); return setState(cur.key === k ? { o: k, od: cur.rev ? "" : "r" } : { o: k, od: "" }); }
  if (e.target.closest("[data-noopen],.case")) return;
  const b = e.target.closest("[data-book]"); if (!b) return;
  if (ui.selecting && st.v === "index") {
    const id = b.dataset.book, i = ui.picked.indexOf(id);
    i < 0 ? ui.picked.push(id) : ui.picked.splice(i, 1);
    b.classList.toggle("picked", i < 0); keepUI(); return bulkBar();
  }
  openBook(b.dataset.book, b);
});
stage.addEventListener("stars", e => { const r = library.act("rate", e.target.closest("[data-book]").dataset.book, { rating: e.detail }); toast(r.message, r.ok); });
stage.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches(".irow")) e.target.click(); });

// ---------- the filter bar: the main filters as round dropdowns, the rest in the panel; sort and grouping on the right ----------
// which facets sit in the bar and how they're named come from query.js; the rest open from "More filters"
const FMORE = Object.keys(FACETS).filter(k => !FACETS[k].bar && !FACETS[k].text);
const pillText = (f, v) => label(f, v, library.all());
const cap1 = t => t.charAt(0).toUpperCase() + t.slice(1);
const findWords = f => FACETS[f].find || `Find a ${FACETS[f].label.toLowerCase()}`;
const ALLF = [...BAR, ...FMORE];
function fbar() {
  const any = ALLF.some(f => f !== "s" && st[f]) || st.q, so = sortOf(st);
  const pill = (f, text, on, k) => `<span class="fpw${on ? " on" : ""}"><button type="button" class="fp${on ? " on" : ""}" data-f="${f}" aria-haspopup="true" aria-expanded="${popFor === f}">${k ? `<span class="fk">${k}</span>` : ""}${esc(text)}<i class="chev" aria-hidden="true"></i></button>${on && f !== "s" ? `<button type="button" class="fx" data-fx="${f}" aria-label="Remove ${esc(FACETS[f]?.label || f)} filter">×</button>` : ""}</span>`;
  const hidden = FMORE.filter(f => st[f]).length;
  $("#fbar").innerHTML = BAR.filter(f => f === "s" || st[f] || result.counts[f]?.opts.length > 0).map(f => pill(f, st[f] ? pillText(f, st[f]) : FACETS[f].label, f === "s" ? st.s !== "read" : !!st[f])).join("")
    + FMORE.filter(f => st[f]).map(f => pill(f, pillText(f, st[f]), true)).join("")
    + `<button type="button" class="fp fmore" data-fpanel aria-expanded="${!fpanelEl.hidden}"><i class="fic" aria-hidden="true"></i>${hidden ? "Filters" : "More filters"}</button>`
    + (any ? `<button type="button" class="fp ghost" data-fclr>Clear all</button>` : "")
    + `<span class="fsp"></span>`
    + `<span class="fpw sort">${pill("o", cap1(so.phrase), false, "Sort").replace(/^<span class="fpw">|<\/span>$/g, "")}<button type="button" class="fdir" data-fdir aria-label="Reverse the order (now ${esc(so.phrase)})" title="Reverse the order"><i aria-hidden="true" class="${so.rev ? "up" : ""}"></i></button></span>`
    + (st.v === "time" ? "" : pill("g", cap1((GROUPS[st.g]?.[0] || GROUPS.none[0]).replace(/^grouped /, "")), false, "Group"))
    // phones only: the sentence, which has the colours, is cut short there
    + pill("cb", cap1(covers.codes.MODES[st.cb || "shelf"].label), false, "Colour").replace('class="fpw', 'class="fpw ph');
}
$("#fbar").addEventListener("click", e => {
  if (e.target.closest("[data-fclr]")) { closePop(); return setState(Object.fromEntries([...ALLF.filter(f => f !== "s"), "q"].map(f => [f, ""]))); }
  const x = e.target.closest("[data-fx]"); if (x) { closePop(); return setState({ [x.dataset.fx]: "" }); }
  if (e.target.closest("[data-fdir]")) { closePop(); return setState({ od: st.od === "r" ? "" : "r" }); }
  if (e.target.closest("[data-fpanel]")) { closePop(); return fpanelEl.hidden ? openPanel() : closePanel(); }
  const t = e.target.closest("[data-f]"); if (!t) return;
  popFor === t.dataset.f ? closePop() : openPop(t.dataset.f, t);
});

// ---------- the filter panel: every filter at once, in three sections, with counts ----------
const fpanelEl = $("#fpanel"), panelUI = { open: new Set(), q: {} };
function openPanel() { fpanelEl.hidden = false; fpanel(); fbar(); fpanelEl.querySelector(".fpx")?.focus(); }
function closePanel() { fpanelEl.hidden = true; fbar(); $("#fbar [data-fpanel]")?.focus(); }
function fpanel() {
  if (fpanelEl.hidden) return;
  const body = fpanelEl.querySelector(".fpb"), top = body ? body.scrollTop : 0, focus = document.activeElement?.closest?.("#fpanel") ? document.activeElement.dataset.pk || document.activeElement.dataset.pq : null;
  const sec = f => {
    const F = FACETS[f], { c } = result.counts[f], on = vals(f, st[f]), opts = result.counts[f].opts.filter(([v]) => !F.part?.(v) || on.includes(v)), many = opts.length > 12, open = panelUI.open.has(f), q = norm(panelUI.q[f] || "");
    if (!opts.length && !st[f]) return "";
    const shown = opts.filter(([v, l], i) => on.includes(v) || (q ? norm(l + " " + v).includes(q) : open || i < 12));
    return `<section class="fsec"><h4>${esc(F.label)}${MULTI.has(f) ? `<small>pick any</small>` : ""}${st[f] && f !== "s" ? `<button type="button" class="lnk" data-fx="${f}">Clear</button>` : ""}</h4>
      ${many ? `<input class="fpq" data-pq="${f}" value="${esc(panelUI.q[f] || "")}" placeholder="${esc(findWords(f))}" aria-label="${esc(findWords(f))}" autocomplete="off">` : ""}
      <div class="fcs">${shown.map(([v, , lb]) => `<button type="button" class="fchip" data-pk="${f}:${esc(v)}" aria-pressed="${on.includes(v)}"${f === "c" ? ` style="--c:${clothOf(v)}"` : ""}>${f === "c" ? `<i aria-hidden="true"></i>` : ""}${esc(lb)}<small>${c[v]}</small></button>`).join("")}
      ${many && !q ? `<button type="button" class="fchip lnk" data-pmore="${f}">${open ? "Show fewer" : `Show all ${opts.length}`}</button>` : ""}</div></section>`;
  };
  fpanelEl.innerHTML = `<div class="fph"><h3>Filters</h3><button type="button" class="fpx" data-pclose aria-label="Close the filters">×</button></div>
    <div class="fpb">${SECTIONS.map(([t, fs]) => `<div class="fgrp"><h3>${t}</h3>${fs.map(sec).join("")}</div>`).join("")}</div>
    <div class="fpf"><button type="button" class="btn ghost" data-fclr>Clear all</button><button type="button" class="btn ink" data-pclose>Show ${result.total} book${result.total === 1 ? "" : "s"}</button></div>`;
  fpanelEl.querySelector(".fpb").scrollTop = top;
  if (focus) { const el = fpanelEl.querySelector(`[data-pk="${CSS.escape(focus)}"],[data-pq="${CSS.escape(focus)}"]`); if (el) { el.focus(); if (el.dataset.pq) el.setSelectionRange(el.value.length, el.value.length); } }
}
fpanelEl.addEventListener("click", e => {
  const t = e.target.closest("[data-pk],[data-fx],[data-pmore],[data-pclose],[data-fclr]"); if (!t) return;
  if ("pclose" in t.dataset) return closePanel();
  if ("fclr" in t.dataset) return setState(Object.fromEntries([...ALLF.filter(f => f !== "s"), "q"].map(f => [f, ""])));
  if (t.dataset.fx) return setState({ [t.dataset.fx]: "" });
  if (t.dataset.pmore) { const f = t.dataset.pmore; panelUI.open.has(f) ? panelUI.open.delete(f) : panelUI.open.add(f); return fpanel(); }
  const [f, ...v] = t.dataset.pk.split(":"); setState({ [f]: toggle(f, st[f], v.join(":")) });
});
fpanelEl.addEventListener("input", e => { const f = e.target.dataset.pq; if (f) { panelUI.q[f] = e.target.value; fpanel(); } });
fpanelEl.addEventListener("keydown", e => { if (e.key === "Escape") { e.stopPropagation(); closePanel(); } });

// ---------- words: a live search pill in the top bar (the sentence's "containing" filter) ----------
const qbox = $("#qbox");
let qT = 0;
qbox.addEventListener("input", () => { $("#qx").hidden = !qbox.value; clearTimeout(qT); qT = setTimeout(() => setState({ q: qbox.value.trim() }, { push: false }), 200); });
qbox.addEventListener("keydown", e => { if (e.key === "Escape") { qbox.value = ""; setState({ q: "" }); qbox.blur(); } });
$("#qx").addEventListener("click", () => { qbox.value = ""; setState({ q: "" }); qbox.focus(); });
function syncQ() { if (document.activeElement !== qbox) qbox.value = st.q || ""; $("#qx").hidden = !qbox.value; }

// ---------- the rail: saved views and shelves, one click each ----------
// Shelves (the rail and the key's chips): a tap brings a shelf to the top of the grouped view (st.top, in the order tapped;
// again sends it back), nothing is filtered away; the rail's eye takes a shelf out or puts it back (st.c), the last one
// stays in. Both are part of the view, so "Save this view" keeps them. (To see one shelf alone, use the Shelf filter.)
// Every rule lives in js/arrange.js (GLOSSARY.md, "Shelf arrangement"); this page only turns taps into moves.
const arrangement = () => shelfArr.read(st, shelves());
const shelfOn = v => arrangement().shown(v);
const topList = () => arrangement().top; // only while grouped by shelf
// the key's chips can arrange the shelves when the bindings are coloured by shelf (each chip is then a shelf)
const arrangeable = () => covers.codes.modeOf(st.cb) === "shelf";
// one move on the shelf arrangement; a shelf that went up is scrolled into view
function arrangeShelves(m, opts) {
  const r = shelfArr.move(st, m, shelves());
  if (r.refused === "last-shelf") return toast("Keep at least one shelf. To see them all again, press “all shelves”.", false);
  sound.play("slide"); setState(r.patch, opts);
  if (r.raised) setTimeout(() => {
    const first = stage.querySelector(".bay, .cgroup, .igroup"); if (!first) return;
    const t = first.getBoundingClientRect().top;
    if (t < 0 || t > innerHeight * 0.7) first.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, 450);
}
const EYE = on => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>${on ? "" : `<path d="M4 20 20 4"/>`}</svg>`;
function arranged(sh) {
  const top = topList(), all = sh.opts.map(o => o[0]);
  const order = [...top.filter(v => all.includes(v)), ...all.filter(v => !top.includes(v))];
  return order.map(v => { const n = top.indexOf(v), on = shelfOn(v);
    return `<div class="rvw sh arr-row${on ? "" : " arr-off"}" style="--c:${clothOf(v)}"><i aria-hidden="true"></i>
      <button type="button" class="arr-top" data-shelf-top="${esc(v)}" aria-pressed="${n >= 0}">${n >= 0 ? `<b class="arr-n">${n + 1}</b>` : ""}<span>${esc(v)}</span></button>
      <small>${sh.c[v]}</small>
      <button type="button" class="arr-eye" data-shelf-eye="${esc(v)}" aria-pressed="${on}" aria-label="${on ? "Hide" : "Show"} the ${esc(v)} shelf" title="${on ? "Hide" : "Show"} this shelf">${EYE(on)}</button></div>`; }).join("");
}
let naming2 = false;
function rail() {
  const all = library.all(), ctx = context(all, { covers });
  const cnt = q => all.filter(b => Object.keys(FACETS).every(k => matches(k, b, q[k], ctx))).length;
  const my = mine(), is = whichView(st, my), known = is.known;
  const sh = result.counts.c;
  $("#rail").innerHTML = `<h3>Views</h3>${PRESETS.map(([n], i) => `<button type="button" class="rvw" data-pre="${i}" aria-pressed="${is.preset === i}"><i aria-hidden="true"></i><span>${esc(n)}</span><small>${cnt(applyPreset(st, i, shelves()))}</small></button>`).join("")}
    ${my.map((p, i) => `<button type="button" class="rvw" data-my="${i}" aria-pressed="${is.mine === i}"><i aria-hidden="true"></i><span>${esc(p.n)}</span><small>${cnt(fromHash(p.h))}</small></button>`).join("")}
    ${naming2 ? `<form class="namer" data-namer2 style="margin-top:6px"><label class="sr" for="vn2">Name this view</label><input id="vn2" placeholder="Name this view" maxlength="40" autocomplete="off" style="width:130px"><button class="btn ink">Save</button></form>`
      : known ? "" : `<button type="button" class="rvw add" data-name2>+ Save this view</button>`}
    <h3>Shelves<small>${shelfArr.isArranged(st) ? `<button type="button" class="lnk" data-shelf-all style="all:unset;cursor:pointer;text-decoration:underline">all shelves</button>` : ""}</small></h3>
    <p class="sh-hint">Tap a shelf to bring it to the top; tap again to send it back. The eye hides or shows it.</p>
    ${arranged(sh)}`;
  if (naming2) $("#vn2").focus();
}
$("#rail").addEventListener("click", e => {
  const t = e.target.closest("[data-pre],[data-my],[data-name2],[data-shelf-all],[data-shelf-top],[data-shelf-eye]"); if (!t) return;
  if (t.dataset.pre) return usePreset(+t.dataset.pre);
  if (t.dataset.my) return useMine(+t.dataset.my);
  if ("shelfAll" in t.dataset) return arrangeShelves({ reset: true });
  if (t.dataset.shelfEye != null) return arrangeShelves({ hide: t.dataset.shelfEye });
  if (t.dataset.shelfTop != null) return arrangeShelves({ raise: t.dataset.shelfTop });
  if ("name2" in t.dataset) { naming2 = true; rail(); }
});
$("#rail").addEventListener("submit", e => {
  e.preventDefault(); const n = $("#vn2").value.trim(); naming2 = false;
  if (n) { saveMine([...mine(), { n, h: toHash(st) }]); toast(`Saved “${n}”`, false); }
  render();
});
$("#rail").addEventListener("keydown", e => { if (e.key === "Escape" && naming2) { naming2 = false; rail(); } });

// ---------- the year panel: what you finished, month by month, and the reads still without a year ----------
const Y = new Date().getFullYear(); // this year (the year panel)
let yv = Y, skip = 0;
const thumb = b => `<button type="button" class="th" data-open="${esc(b.id)}" style="${covers.paint(b)}" aria-label="Open ${esc(b.title)}">${covers.front(b)}</button>`;
const yearPage = y => `wrapped.html?${askSample ? "sample&" : ""}year=${y}`, yearLink = y => `<span><span class="yown">${isSample ? `${esc(SITE.owner)}'s` : "Your"} </span>${y} in books</span> <small>Cards to save and share</small>`;
// The panel and the Finished filter follow each other: a year or month picked in one shows in the other.
let finSeen = null; // the filter the panel last followed (after that its arrows are free to look around)
const yearOn = () => { const xs = vals("fin", st.fin); return xs.length === 1 && xs[0].startsWith(String(yv)) ? xs[0] : ""; }; // only this year, or one month of it, on the shelves
const showFinished = v => setState({ fin: v, ...(v && !["read", "all"].includes(st.s) ? { s: "read" } : {}) });
function yearPanel() {
  if ((st.fin || "") !== finSeen) { finSeen = st.fin || ""; const v = vals("fin", st.fin).filter(x => x !== "none").pop(); if (v) yv = +v.slice(0, 4); }
  const all = library.all();
  const years = [...new Set([Y, ...finishYears(all)])].sort((a, b) => a - b);
  if (!years.includes(yv)) yv = Y;
  const at = years.indexOf(yv), yr = finishedIn(all, yv), done = yr.books, titles = new Set(done.map(b => b.id)).size; // a book read twice this year is two reads, one title
  const pages = done.reduce((n, b) => n + (covers.pagesOf(b) || 0), 0), authors = new Set(done.map(b => b.author)).size;
  // the blocks fill the chart whatever you read: the longest book and the busiest month set the scale
  const long = b => covers.pagesOf(b) || 300, parts = [...yr.months.map(m => m.books), yr.unsure], ROOMY = 128;
  const scale = Math.min(42 / Math.max(1, ...done.map(long)), ROOMY / Math.max(1, ...parts.map(bs => bs.reduce((n, b) => n + long(b), 0))));
  const least = Math.max(3, Math.min(12, ROOMY / Math.max(1, ...parts.map(bs => bs.length)) - 2)), on = vals("fin", st.fin), only = yearOn();
  const goal = yv === Y ? +prefs.get("goal") || 0 : 0;
  const cols = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, ...(yr.unsure.length ? [0] : [])].map(m => {
    const here = m ? yr.months[m - 1].books : yr.unsure, v = `${yv}-${String(m).padStart(2, "0")}`, name = m ? `${MONTHS[m - 1]} ${yv}` : `${yv}, month not set`;
    return `<button type="button" class="ymo${yv === Y && m === new Date().getMonth() + 1 ? " now" : ""}" data-ym="${v}" aria-pressed="${on.includes(v)}"${here.length || on.includes(v) ? "" : " disabled"} aria-label="${name}, ${here.length} book${here.length === 1 ? "" : "s"}" title="${esc([name, ...here.slice(0, 8).map(b => String(b.title).split(":")[0]), ...(here.length > 8 ? [`and ${here.length - 8} more`] : [])].join("\n"))}"><b>${m ? MONTHS[m - 1][0] : "?"}</b>${here.map(b => `<i class="yslab" style="${covers.paint(b)};--h:${Math.max(least, Math.round(long(b) * scale))}px"></i>`).join("")}${here.length ? `<small>${here.length}</small>` : ""}</button>`;
  }).join("");
  const und = all.filter(b => b.status === "read" && !ownFinish(b)), nx = und.length ? und[skip % und.length] : null;
  const reading = all.filter(b => b.status === "reading");
  const next = all.filter(b => b.status === "to-read").sort((a, b) => (b.priority ? 1 : 0) - (a.priority ? 1 : 0) || (covers.pagesOf(a) || 1e5) - (covers.pagesOf(b) || 1e5));
  $("#yside").innerHTML = `<button type="button" class="yx" data-yclose aria-label="Close">×</button><div class="yrh"><button type="button" data-yv="${years[at - 1] ?? ""}" ${at > 0 ? "" : "disabled"} aria-label="Year before">‹</button><h2><button type="button" class="yrpick" data-f="fin" aria-haspopup="true" aria-expanded="${popFor === "fin"}" aria-label="${yv}: pick a year or month">${yv}</button></h2><button type="button" data-yv="${years[at + 1] ?? ""}" ${at < years.length - 1 ? "" : "disabled"} aria-label="Year after">›</button></div>
    <p class="yrsum">${done.length ? `<b>${done.length} book${done.length > 1 ? "s" : ""}</b> finished${pages ? `, ${pages.toLocaleString("en-GB")} pages` : ""} by ${authors} author${authors > 1 ? "s" : ""}.` : `Nothing finished in ${yv} has a date yet. Give your reads a year and they stack up here, month by month.`}</p>
    ${goal ? `<div class="ygoal"><span role="img" aria-label="${done.length} of ${goal} books"><i style="width:${Math.min(100, Math.round(done.length / goal * 100))}%"></i></span><small>${done.length >= goal ? `Your goal of ${goal} is reached` : `${goal - done.length} to go to your goal of ${goal}`}</small></div>` : ""}
    ${done.length ? `<div class="ymonths" role="group" aria-label="Books finished in ${yv}, by month" style="grid-template-columns:repeat(${yr.unsure.length ? 13 : 12},minmax(0,1fr))">${cols}</div>
    <div class="yact">${only === String(yv) ? "" : `<button type="button" data-ym="${yv}">${only ? `All of ${yv}` : `Show ${titles === 1 ? "this book" : `these ${titles} books`}`}</button>`}${only ? `<button type="button" data-ym="">Show every year</button>` : "<small>or pick a month</small>"}</div>` : ""}
    ${done.length ? `<a class="yrgo" href="${yearPage(yv)}">${yearLink(yv)}</a>` : ""}
    ${nx ? `<div class="blk hot"><h3>Date your reads<button type="button" class="lnk" data-ym="none">See all ${und.length}</button></h3><div class="ybt">${thumb(nx)}<div><b>${esc(String(nx.title).split(":")[0])}</b><span>${esc(nx.author)}</span></div></div>
      <div class="qchips" role="group" aria-label="Finished in">${[0, 1, 2, 3].map(k => `<button type="button" data-qy="${Y - k}" data-for="${esc(nx.id)}">${Y - k}</button>`).join("")}<button type="button" data-earlier="${esc(nx.id)}">Earlier…</button><button type="button" class="lnk" data-skip>Skip</button></div></div>` : ""}
    ${reading.length ? `<div class="blk"><h3>Reading now<small>tap the cover to log a page</small></h3>${reading.map(b => { const P = covers.pagesOf(b), c = b.currentPage || 0; return `<div class="ybt"><button type="button" class="th" data-log="${esc(b.id)}" style="${covers.paint(b)}" aria-label="Log a page in ${esc(b.title)}">${covers.front(b)}</button><div><b>${esc(String(b.title).split(":")[0])}</b><span>${esc(b.author)}</span>${P ? `<div class="prog2"><i style="width:${Math.min(100, Math.round(c / P * 100))}%"></i></div><small style="color:var(--sage)">Page ${c} of ${P}</small>` : ""}</div></div>`; }).join("")}</div>` : ""}
    ${next.length ? `<div class="blk"><h3>Up next<small>${next.length}, shortest first</small></h3><div class="minis">${next.slice(0, 12).map(b => `<div class="ybt">${thumb(b)}<span>${esc(String(b.title).split(":")[0])}</span></div>`).join("")}</div></div>` : ""}`;
}
$("#yside").addEventListener("click", e => {
  const t = e.target.closest("[data-yv],[data-ym],[data-f],[data-skip],[data-qy],[data-earlier],[data-log],[data-open],[data-yclose]"); if (!t) return;
  if ("yclose" in t.dataset) return closeYear();
  // the arrows look around; when this year is what's on the shelves, the shelves come along
  if (t.dataset.yv != null) {
    if (!t.dataset.yv) return;
    const was = yearOn(), way = t.getAttribute("aria-label"); yv = +t.dataset.yv;
    if (was) showFinished(finishedIn(library.all(), yv).books.length ? String(yv) : ""); else yearPanel();
    return $(`#yside [aria-label="${way}"]:not([disabled])`)?.focus();
  }
  if (t.dataset.ym != null) { const v = t.dataset.ym, off = v === st.fin; showFinished(off ? "" : v); if (yearOpen() && !off) return closeYear(true); return ($(`#yside [data-ym="${v}"]`) || $("#yside .yact button"))?.focus({ preventScroll: true }); }
  if (t.dataset.f) return popFor === t.dataset.f ? closePop() : openPop(t.dataset.f, t);
  if ("skip" in t.dataset) { skip++; return yearPanel(); }
  if (t.dataset.qy) { const r = library.act("finished", t.dataset.for, { date: t.dataset.qy }); sound.play("thud"); return toast(r.message, r.ok); }
  if (t.dataset.earlier) return popFor === "finish" ? closePop() : openFinish([t.dataset.earlier], t);
  if (t.dataset.log) return logPop(library.get(t.dataset.log), t);
  if (t.dataset.open) { closeYear(); openBook(t.dataset.open, anchorFor(t.dataset.open)); }
});
// On a phone or tablet the same panel opens over the page: a sheet from the bottom, or from the side where there's width for it.
// Everything behind it is inert, so the Tab key stays inside; a month you pick closes it and shows those books.
const yside = $("#yside"), yearOpen = () => yside.classList.contains("ysheet"), behind = () => document.querySelectorAll(".bar,.fbar,.banner,#rail,#main,#dock");
let yearBack = null; // the phone's back button closes the sheet, not the site
function latestYear() { const ys = finishYears(library.all()); return ys.includes(Y) || !ys.length ? Y : ys.at(-1); }
function openYear() {
  closePop(); if (!yearOn()) yv = latestYear();
  yearPanel(); yside.classList.add("ysheet"); yside.scrollTop = 0; $("#yveil").hidden = false; document.documentElement.classList.add("ylock");
  yside.setAttribute("role", "dialog"); yside.setAttribute("aria-modal", "true"); behind().forEach(x => { x.inert = true; });
  yside.focus({ preventScroll: true });
  if ("CloseWatcher" in window) { yearBack = new CloseWatcher(); yearBack.onclose = () => { yearBack = null; closeYear(); }; }
}
function closeYear(look = false) {
  if (!yearOpen()) return;
  closePop(); yside.classList.remove("ysheet"); $("#yveil").hidden = true; document.documentElement.classList.remove("ylock");
  yside.removeAttribute("role"); yside.removeAttribute("aria-modal"); behind().forEach(x => { x.inert = false; });
  yearBack?.destroy(); yearBack = null;
  if (look) scrollTo({ top: 0, behavior: "instant" });
  $("#ynow [data-yopen]")?.focus({ preventScroll: true });
}
$("#yveil").addEventListener("click", () => closeYear());
addEventListener("keydown", e => { if (e.key !== "Escape" || !yearOpen() || document.querySelector("dialog[open]")) return; e.preventDefault(); if (!pop.hidden) { closePop(); yside.focus({ preventScroll: true }); } else closeYear(); }, true);
matchMedia("(min-width:1100px)").addEventListener("change", e => { if (e.matches) closeYear(); });
// keep the sticky headings under the two header rows
// (only when a height really changed: --bh / --hh are inherited, so setting them restyles the whole page)
let topSizes = "";
const sizeTop = () => { const b = $(".bar").offsetHeight, f = $("#fbar").offsetHeight; if (topSizes === b + "," + f) return; topSizes = b + "," + f; document.documentElement.style.setProperty("--bh", b + "px"); document.documentElement.style.setProperty("--hh", b + f + "px"); };
new ResizeObserver(sizeTop).observe($(".bar")); new ResizeObserver(sizeTop).observe($("#fbar"));

// ---------- an empty library: three ways to start ----------
function startPage() {
  const way = (k, title, text, go) => `<button type="button" class="st-way" data-start="${k}"><b>${title}</b><span>${text}</span><i>${go}</i></button>`;
  const name = prefs.get("name") || "", app = !!install && inApp();
  return `<div class="start"><h1 id="st-h">${esc(whose(name))} shelves are ready</h1>
    <p>There's nothing on them yet. Pick a way to begin. Your books stay on this device, with no account.${app && install.ios ? " Already have shelves in Safari? Download a copy there, then bring it in here." : ""}</p>
    <div class="st-name"><label for="st-name">What's your name?</label><input id="st-name" maxlength="${NAME_MAX}" autocomplete="given-name" enterkeyhint="done" value="${esc(name)}" placeholder="First name, if you like"></div>
    <div class="st-ways">${way("import", "Bring your books", "From Goodreads, StoryGraph, LibraryThing, Libib or a spreadsheet. A copy you downloaded from Lucubra works too.", "Bring them in")}
      ${way("lists", "Start with a list", "Classics, fantasy, mysteries and more: a dozen well-loved books of a kind, put on your wishlist.", "See the lists")}
      ${way("acquire", "Add one book", "The one you're reading now, or the last one you loved.", "Add a book")}</div>
    ${SITE.public ? `<p>Just looking? <a href="?sample">Walk around ${esc(SITE.owner)}'s shelves</a>.${app ? "" : ` You can also <button type="button" class="lnk" data-me>install Lucubra as an app</button>.`}</p>` : ""}</div>`;
}
stage.addEventListener("input", e => { if (e.target.id !== "st-name") return; setName(cleanName(e.target.value)); $("#st-h").textContent = `${whose(prefs.get("name"))} shelves are ready`; });
stage.addEventListener("keydown", e => { if (e.target.id === "st-name" && e.key === "Enter") e.target.blur(); });
stage.addEventListener("click", e => { if (e.target.closest("[data-me]")) openSheet("profile"); });
stage.addEventListener("click", e => {
  const t = e.target.closest("[data-start],[data-everything]"); if (!t) return;
  if ("everything" in t.dataset) return setState({ s: "all" });
  openSheet(t.dataset.start === "acquire" ? "acquire" : "import");
  if (t.dataset.start === "lists") sheetBody.querySelector(".im-start")?.scrollIntoView({ block: "start" });
});

// ---------- render ----------
function render() {
  const before = snapshot(stage); // where the books are now, before anything on the page changes (flip.js)
  covers.look({ colours: st.cb, pictures: !SITE.public && st.cv === "pics" });
  document.body.dataset.room = roomOf(); roomSwitch();
  result = shelfArr.arrange(run(library.all(), st, { covers, tasteFor: taste }), st, shelves());
  document.title = `${phraseOf("s", st.s).replace(/^./, c => c.toUpperCase())} · Lucubra`;
  sentence(result); presets(); tools(); fbar(); fpanel(); rail(); yearPanel(); syncQ();
  morph(stage, () => views.render(stage, result, st, ui), before);
  const fresh = !library.all().length && !isSample && !src.behind; // behind: there is a library, it just couldn't be opened
  document.body.classList.toggle("fresh", fresh);
  if (fresh) stage.innerHTML = startPage();
  else if (!result.total) {
    const opts = ["c", ...OPTIONAL].filter(f => st[f]);
    stage.innerHTML = `<div class="nothing"><p>${opts.length || st.q ? "No books match all of that." : st.s === "read" ? "You haven't marked a book as read yet." : "No books here yet."}</p>${opts.length ? `<div class="row wrap">${opts.map(f => `<button type="button" class="pre" data-drop="${f}">Drop “${esc(phraseOf(f, st[f]))}”</button>`).join("")}</div>` : st.s && st.s !== "all" && !st.q ? `<div class="row"><button type="button" class="btn ink" data-everything>Show every book (${library.all().length})</button></div>` : `<p class="hint">Pick another set of books in the sentence above.</p>`}</div>`;
  }
  keyStrip(); bulkBar(); dock(); keepUI();
}
let raf = 0;
library.subscribe(e => {
  if (e?.type === "save-failed" || e?.type === "saved") return saveTrouble(e.type === "save-failed", e.why);
  if (["add", "import", "restore"].includes(e?.type)) protect();
  if (!prefs.get("since")) prefs.set("since", today());
  tasteFor = makeTaste(library.all()); cancelAnimationFrame(raf); raf = requestAnimationFrame(render); if (sheetKind === "diary") openSheet("diary");
});
// changes are saved a moment after you make them; closing the page or switching away saves what is still waiting
addEventListener("pagehide", () => library.flush());
document.addEventListener("visibilitychange", () => { if (document.hidden) library.flush(); else if (stale) refresh(); });
// Another tab saved: this one now shows an older library, and keep.js won't let it save over the newer one. It opens the
// newer one by itself, unless you're in the middle of something here; then it says so.
let stale = false;
const refresh = () => (document.querySelector("dialog[open]") || document.activeElement?.matches("input,textarea,select") ? saveTrouble(true, "elsewhere") : location.reload());
if (!isSample) src.onElsewhere(() => { stale = true; if (!document.hidden) refresh(); });
if (src.behind) saveTrouble(true, "unreachable");
// once there is something of yours to lose, ask the browser not to clear it when space runs low (some ask you first)
let asked = isSample;
async function protect() {
  if (asked) return; asked = true;
  try { if (!(await navigator.storage.persisted())) await navigator.storage.persist(); } catch { /* this browser has no such promise to give */ }
}
// a save that didn't work (this browser's storage is full, say) is said plainly, with a way to keep the changes
function saveTrouble(on, why = "") {
  let b = $("#save-trouble");
  if (!on) return b?.remove();
  if (b?.dataset.why === why) return;
  b?.remove();
  b = Object.assign(document.createElement("p"), { id: "save-trouble", className: "banner" });
  b.setAttribute("role", "alert"); b.dataset.why = why;
  const [text, label, press] = {
    elsewhere: ["You changed your library in another tab, so changes made here can't be saved. Reload to carry on from the newer one.", "Reload", () => location.reload()],
    unreachable: ["Your newest library couldn't be opened just now, so nothing is saved on this page. Close other Lucubra tabs, then reload.", "Reload", () => location.reload()],
  }[why] || [`Your last changes couldn't be saved in ${HERE}. Download a copy before you close it.`, "Download my library", downloadLibrary];
  b.innerHTML = `${text} <button type="button" class="pub-btn">${label}</button>`;
  b.querySelector("button").onclick = press;
  $("#banner").after(b);
}

// ---------- command palette ----------
const pal = $("#palette"), pin = $("#pal-in"), plist = $("#pal-list");
let palItems = [], palSel = 0;
const COMMANDS = [
  ...(isSample ? [] : [[`Your profile: name, copies${install ? ", install the app" : ""}`, () => openSheet("profile")]]),
  ["Pick a book for me", () => pickForMe()],
  ["Sort my wishlist, one book at a time", () => startTriage()],
  ["Add a book", () => openSheet("acquire")],
  ["Bring my library (Goodreads, StoryGraph, LibraryThing, Libib, CSV)", () => openSheet("import")],
  ...(SITE.public && !isSample ? [[`Look at ${SITE.owner}'s library (the sample)`, () => (location.href = location.pathname + "?sample")]] : []),
  ["Open the diary", () => openSheet("diary")],
  ["Fill in the gaps", () => openSheet("gaps")],
  ["Download my library", downloadLibrary],
  [isSample ? `${SITE.owner}'s year in books` : "Your year in books", () => { location.href = "wrapped.html" + (askSample ? "?sample" : ""); }],
  ...Object.entries(VIEWS).map(([k, l]) => [`Lay them out as ${l.toLowerCase()}`, () => setState({ v: k })]),
  ...PRESETS.map(([n], i) => [`Show ${n.charAt(0).toLowerCase() + n.slice(1)}`, () => usePreset(i)]),
  ...Object.entries(ROOMS).map(([k, R]) => [`Go to the ${R.name.toLowerCase().replace(/^the /, "")} room`, () => setState({ th: k === "library" ? "" : k, v: "shelf" })]),
  ...Object.entries(covers.codes.MODES).map(([k, M]) => [`Colour the books by ${M.label.toLowerCase()}`, () => setState({ cb: k })]),
  ["Stack the books in piles", () => setState({ v: "shelf", ar: "stacks" })],
  ...(SITE.public ? [] : [["Show cover pictures", () => setState({ cv: "pics" })], ["Show lettered covers only", () => setState({ cv: "" })]]),
  ["Stand the books up", () => setState({ v: "shelf", ar: "" })],
  ["Sort into a spectrum", () => setState({ o: "colour" })],
  ["Undo the last change", () => { if (library.undo()) toast("Undone.", false); }],
  ["Restore a library I downloaded", () => openSheet("import")],
  ...(SITE.public ? [["Send feedback or report a problem (opens GitHub)", () => window.open(SITE.feedback, "_blank", "noopener")]] : []),
  ...(sound.available ? [["Turn sound on or off", () => toggleSound()]] : []),
];
function palRender() {
  const q = norm(pin.value).trim();
  const cmds = COMMANDS.filter(([l]) => !q || norm(l).includes(q)).slice(0, q ? 4 : 9).map(([l, f]) => ({ l, f, kind: "cmd" }));
  const bks = q.length > 1 ? library.all().filter(b => b.status !== "dismissed" && norm(b.title + " " + b.author + " " + (b.series || "")).includes(q))
    .sort((a, b) => (norm(b.title).startsWith(q)) - (norm(a.title).startsWith(q)) || (a.status === "recommended") - (b.status === "recommended")).slice(0, 8)
    .map(b => ({ l: b.title, sub: `${b.author}, ${STATUS[b.status]}`, b, kind: "book" })) : [];
  palItems = [...bks, ...cmds];
  palSel = Math.min(palSel, Math.max(0, palItems.length - 1));
  plist.innerHTML = palItems.map((it, i) => `<li role="option" id="po${i}" aria-selected="${i === palSel}" data-i="${i}">${it.kind === "book" ? `<i class="dot" style="${covers.paint(it.b)}"></i>` : `<i class="dot cmd">⌘</i>`}<span><b>${esc(it.l)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ""}</span></li>`).join("")
    || `<li class="none">No book or command matches. <button type="button" data-addq>Add “${esc(pin.value)}” as a new book</button></li>`;
  pin.setAttribute("aria-activedescendant", palItems.length ? "po" + palSel : "");
}
function palOpen() { pin.value = ""; palSel = 0; palRender(); pal.showModal(); pin.focus(); }
function palRun(i) { const it = palItems[i]; if (!it) return; pal.close(); if (it.kind === "book") openBook(it.b.id, anchorFor(it.b.id)); else it.f(); }
pin.addEventListener("input", () => { palSel = 0; palRender(); });
pin.addEventListener("keydown", e => {
  if (e.key === "ArrowDown") { palSel = Math.min(palItems.length - 1, palSel + 1); palRender(); e.preventDefault(); }
  if (e.key === "ArrowUp") { palSel = Math.max(0, palSel - 1); palRender(); e.preventDefault(); }
  if (e.key === "Enter") { e.preventDefault(); palRun(palSel); }
});
plist.addEventListener("click", e => {
  if (e.target.closest("[data-addq]")) { sheetUI.acq = { ...(sheetUI.acq || {}), title: pin.value }; pal.close(); return openSheet("acquire"); }
  const li = e.target.closest("[data-i]"); if (li) palRun(+li.dataset.i);
});
pal.addEventListener("click", e => { if (e.target === pal) pal.close(); });

// ---------- top bar ----------
function startTriage() {
  const pileView = ["recommended", "pile"].includes(st.s);
  const ids = (pileView ? result.items.filter(b => b.status === "recommended") : library.all().filter(b => b.status === "recommended").sort((a, b) => taste(b).score - taste(a).score)).map(b => b.id);
  if (!ids.length) return toast("The wishlist is empty.", false);
  triage.open(ids);
}
// the button says what the sound is now ("Sound: on"), and turning it on plays a page turn, so you hear that it works
function toggleSound() { sound.muted = !sound.muted; paintMute(); if (!sound.muted) sound.play("page"); }
function paintMute() {
  const m = $("#mute"); m.setAttribute("aria-pressed", String(!sound.muted));
  m.textContent = sound.muted ? "Sound: off" : "Sound: on"; m.title = sound.muted ? "Turn the paper sounds on" : "Turn the paper sounds off";
}
// the sound button shows only when there are recordings to play (see sound.js)
$("#mute").hidden = !sound.available;
paintMute();
$("#mute").onclick = toggleSound;
$("#search").onclick = palOpen;
$("#dice").onclick = () => { $("#dice").classList.remove("roll"); void $("#dice").offsetWidth; $("#dice").classList.add("roll"); pickForMe(); };
$("#tri").onclick = startTriage;
$("#add").onclick = () => openSheet("acquire");
$("#dia").onclick = () => openSheet("diary");
$("#gaps").onclick = () => openSheet("gaps");
$("#brand").onclick = e => { e.preventDefault(); openSheet("name"); };
sheetBody.addEventListener("gaps-toast", e => toast(e.detail.message, e.detail.ok));
addEventListener("keydown", e => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || document.querySelector("dialog[open]");
  if ((e.key === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !typing)) { e.preventDefault(); if (!pal.open) palOpen(); }
  if (e.key === "z" && (e.ctrlKey || e.metaKey) && !typing) { if (library.undo()) toast("Undone.", false); e.preventDefault(); }
  if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && /^[1-4]$/.test(e.key)) setState({ v: Object.keys(VIEWS)[+e.key - 1] });
});
// the room's glow follows the pointer: at most once a frame (--mx / --my are registered as not inherited in index.html, so this restyles <body> only)
let glowRaf = 0, glowX = 0, glowY = 0;
addEventListener("pointermove", e => {
  glowX = e.clientX; glowY = e.clientY;
  if (!glowRaf) glowRaf = requestAnimationFrame(() => { glowRaf = 0; document.body.style.setProperty("--mx", glowX + "px"); document.body.style.setProperty("--my", glowY + "px"); });
}, { passive: true });

// ---------- start ----------
render();
startCursor();
document.body.classList.add("ready");
{ const o = prefs.get("open"); if (o && library.get(o.id)) openBook(o.id, null, { page: o.spread || 0, instant: true }); }

// the public site: arriving from "Bring your own library", open the import sheet straight away
if (prefs.get("import")) { prefs.remove("import"); openSheet("import"); }
