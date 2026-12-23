// Library: the one module that owns the books.
// Interface: createLibrary(books, store) -> { all, get, act, undo, canUndo, subscribe, stats, flush }
//  - flush() saves at once whatever is still waiting to be saved; the page calls it when it is closed or put in the background.
//  - subscribers also hear { type: "save-failed", why } (why: keep.js's error code) when a save didn't work (the change is only in this tab) and { type: "saved" }
//    once a later one does.
//  - act(action, id, payload) is the only way to change data. act("import", null, { books }) adds many at once (exports.js reads them). It validates, records one undo step,
//    notifies subscribers and asks the store to save. Returns { ok, message }.
//    act("restore", null, { books, mode }) puts back a downloaded copy (backup.js) as it was, ids and history included:
//    mode "add" brings only the books you don't have, "replace" makes the library exactly that copy; { dry: true } only counts.
//  - store is an adapter with save(books) -> Promise. The real ones come from openLibrary in source.js (the artifact's
//    files, or this browser's storage); memoryStore below is for tests.
//  - facts you change with "edit" are marked as yours (book.from[field] = "you"); "fill" sets facts found by the catalogue.

import { FACTS } from "./records.js?v=d33bae7f88";

export const STATUS = { read: "Read", reading: "Reading", "to-read": "Up next", recommended: "Wishlist", dismissed: "Set aside" };
// the copies you own of a book (book.copies, a list; empty or missing = you don't own it): physical or digital
export const COPIES = { print: "Print", ebook: "E-book", audio: "Audiobook" };
export const ownedLine = b => (b.copies || []).filter(c => COPIES[c]).map(c => COPIES[c].toLowerCase()).join(" and ");

export const today = () => {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
};
export const parseDay = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const dayDiff = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 864e5);
const norm = s => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const short = t => (t.length > 42 ? t.slice(0, 40) + "…" : t);

// ---------- finish dates: the one rule for the whole app (the library, the year panel, the diary, the year in books) ----------
// A finish date can be a full day (2026-09-14), a month (2026-09) or just a year (2026): you rarely remember the day.
export const FIN_RE = /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/;
export const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString("en-GB", { month: "long" }));
export const MONTHS_SHORT = MONTHS.map(m => m.slice(0, 3));

// When a book was finished: its finish date; else the latest re-read's; else, for a read book, the last day in its reading log.
export function finishedOn(b) {
  if (b.finishedDate) return b.finishedDate;
  const re = (b.reads || []).map(r => r.finished).filter(Boolean).sort().pop();
  if (re) return re;
  if (b.status === "read" && b.progressLog?.length) return b.progressLog[b.progressLog.length - 1].date;
  return null;
}

// A finish date (or any day) in words. form: "long"  in 2026 · October 2026 · 12 October 2026
//                                          "plain" 2026 · October 2026 · 12 October 2026
//                                          "short" 2026 · Oct 2026 · Oct 2026
//                                          "month" Some time in 2026 · October 2026 · October 2026   (for grouping)
export function fmtFinished(s, form = "long") {
  if (!s) return "";
  const [y, m, d] = String(s).split("-").map(Number);
  if (!m) return form === "long" ? `in ${y}` : form === "month" ? `Some time in ${y}` : String(y);
  if (form === "short") return `${MONTHS_SHORT[m - 1]} ${y}`;
  if (form === "month" || !d) return `${MONTHS[m - 1]} ${y}`;
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

// The date to save when you pick a year and maybe a month: keeps the day you had if the year and month didn't change.
export function finishDate(year, month, old = "") {
  const y = String(year ?? "").trim(), m = month ? String(month).padStart(2, "0") : "";
  if (!/^\d{4}$/.test(y)) return null;
  if (!m) return y;
  return String(old || "").startsWith(`${y}-${m}-`) ? old : `${y}-${m}`;
}

// The books finished in a year: read books only, in finish order, by month, plus those whose month you didn't set.
export function finishedIn(books, year) {
  const y = String(year);
  const list = books.filter(b => b.status === "read" && (finishedOn(b) || "").startsWith(y)).sort((a, b) => finishedOn(a).localeCompare(finishedOn(b)));
  const month = b => +finishedOn(b).slice(5, 7) || 0;
  return { year: +year, books: list, months: MONTHS.map((name, i) => ({ name, books: list.filter(b => month(b) === i + 1) })), unsure: list.filter(b => !month(b)) };
}

// Every year with a finished book in it, oldest first.
export const finishYears = books => [...new Set(books.filter(b => b.status === "read").map(b => +(finishedOn(b) || "").slice(0, 4)).filter(Boolean))].sort((a, b) => a - b);

export function pace(b) {
  const L = b.progressLog || [];
  if (L.length < 2) return null;
  const a = L[0], z = L[L.length - 1], d = dayDiff(a.date, z.date), p = z.page - a.page;
  if (d <= 0 || p <= 0) return null;
  const per = p / d, left = (b.pages || 0) - z.page;
  return { perDay: per, daysLeft: left > 0 ? Math.ceil(left / per) : 0 };
}

// the same book under two spellings: its title without the subtitle, and the author's surname
const sameBook = b => norm(String(b.title).split(/[:(]/)[0]).replace(/[^a-z0-9]+/g, " ").trim() + "|" + norm(String(b.author).split(/\s+/).pop()).replace(/[^a-z]/g, "");

export function createLibrary(initial, store) {
  let books = initial.map(b => ({ lists: [], ...b }));
  const undoStack = [];
  const subs = new Set();
  let saveTimer = null, failing = false;

  const get = id => books.find(b => b.id === id);
  const emit = (change) => subs.forEach(fn => fn(change));
  const save = async () => {
    clearTimeout(saveTimer); saveTimer = null;
    try { await store.save(books); if (failing) { failing = false; emit({ type: "saved" }); } }
    catch (e) { failing = true; emit({ type: "save-failed", why: e?.code }); }
  };
  const scheduleSave = () => { clearTimeout(saveTimer); saveTimer = setTimeout(save, 1800); };
  const flush = () => (saveTimer ? save() : Promise.resolve());

  function logPage(b, page) {
    page = Math.max(0, Math.round(page));
    if (b.pages) page = Math.min(page, b.pages);
    b.currentPage = page;
    b.progressLog = b.progressLog || [];
    const t = today(), last = b.progressLog[b.progressLog.length - 1];
    if (last && last.date === t) last.page = Math.max(last.page, page); else b.progressLog.push({ date: t, page });
    if (!b.startedDate) b.startedDate = t;
    if (page !== (b.beforeStart?.currentPage || 0)) delete b.beforeStart; // real progress: "started by mistake" no longer applies
  }

  // A book that was put down keeps its start date, bookmark and log; picking it up again carries on from there.
  // Starting a book remembers how it was before (beforeStart), so "started by mistake" can put it back exactly,
  // until the first page or session is logged.
  function setStatus(b, s) {
    const was = b.status;
    if (s === "reading" && was !== "reading") {
      b.beforeStart = JSON.parse(JSON.stringify({ status: was, startedDate: b.startedDate ?? null, currentPage: b.currentPage ?? null,
        progressLog: b.progressLog ?? null, putDown: b.putDown ?? null, priority: b.priority ?? null, priorityOrder: b.priorityOrder ?? null }));
    }
    b.status = s;
    if (s !== "to-read") { b.priority = false; b.priorityOrder = null; }
    if (s === "reading" && was !== "reading") {
      if (b.putDown) {
        b.progressLog = b.progressLog || [];
        b.progressLog.push({ date: today(), page: b.currentPage || 0 });
        b.startedDate = b.startedDate || today();
      } else {
        b.startedDate = today();
        b.currentPage = was === "to-read" ? (b.currentPage || 0) : 0;
        b.progressLog = [{ date: today(), page: b.currentPage }];
      }
    }
    if (s !== "reading") delete b.beforeStart;
    delete b.putDown;
    if (s === "read" && was !== "read") b.finishedDate = today();
  }

  function slug(t, a) {
    const s = norm(t + " " + a).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "book";
    let id = s, i = 2;
    while (get(id)) id = s + "-" + i++;
    return id;
  }

  // Every mutation lives here. Each returns the message shown to the reader.
  const ACTIONS = {
    start(b) { setStatus(b, "reading"); return `Opened “${short(b.title)}”`; },
    queue(b) { setStatus(b, "to-read"); return `“${short(b.title)}” is up next`; },
    putDown(b) {
      if (b.status !== "reading") return null;
      const page = b.currentPage || 0;
      setStatus(b, "to-read");
      b.putDown = { date: today(), page };
      return `Put “${short(b.title)}” down${page ? ` at page ${page}` : ""}. It's waiting in Up next`;
    },
    unstart(b) {
      const was = b.beforeStart;
      if (b.status !== "reading" || !was) return null;
      for (const k of ["startedDate", "currentPage", "progressLog", "putDown", "priority", "priorityOrder"]) { if (was[k] == null) delete b[k]; else b[k] = was[k]; }
      b.status = was.status || "to-read";
      delete b.beforeStart;
      return `“${short(b.title)}” is back where it was`;
    },
    wishlist(b) { setStatus(b, "recommended"); return `“${short(b.title)}” is back on the wishlist`; },
    dismiss(b) { setStatus(b, "dismissed"); return `Set aside “${short(b.title)}”`; },
    markRead(b) { setStatus(b, "read"); return `“${short(b.title)}” shelved as read`; },
    reread(b) { setStatus(b, "to-read"); return `“${short(b.title)}” queued for a reread`; },
    log(b, { page, delta }) {
      const p = page ?? (b.currentPage || 0) + delta;
      logPage(b, p);
      return `Page ${b.currentPage} logged`;
    },
    session(b, { minutes, toPage }) {
      const from = b.currentPage || 0;
      if (toPage != null) logPage(b, toPage);
      b.sessions = b.sessions || [];
      delete b.beforeStart;
      b.sessions.push({ date: today(), minutes: Math.max(1, Math.round(minutes)), from, to: b.currentPage || from });
      return `${Math.round(minutes)} minutes logged${toPage != null ? `, now on page ${b.currentPage}` : ""}`;
    },
    finish(b, { rating, reaction, thoughts } = {}) {
      if (b.pages) logPage(b, b.pages);
      setStatus(b, "read");
      if (rating) b.rating = rating;
      if (reaction !== undefined) b.reaction = reaction;
      if (thoughts) b.thoughts = thoughts;
      return `“${short(b.title)}” is finished and shelved`;
    },
    rate(b, { rating }) { b.rating = b.rating === rating ? null : rating; return b.rating ? `Rated ${+(+b.rating).toFixed(2)} of 5` : "Rating cleared"; },
    react(b, { reaction }) { b.reaction = b.reaction === reaction ? null : reaction; return "Noted"; },
    favourite(b) { b.favorite = !b.favorite; return b.favorite ? "Added to favourites" : "Removed from favourites"; },
    own(b, { copy }) {
      if (!COPIES[copy]) return null;
      const has = new Set(b.copies || []);
      has.has(copy) ? has.delete(copy) : has.add(copy);
      b.copies = Object.keys(COPIES).filter(c => has.has(c));
      if (!b.copies.length) delete b.copies;
      return has.has(copy) ? `Owned as ${copy === "print" ? "a print copy" : copy === "ebook" ? "an e-book" : "an audiobook"}` : `No ${COPIES[copy].toLowerCase()} copy any more`;
    },
    note(b, { thoughts }) { b.thoughts = thoughts?.trim() || null; return "Marginalia saved"; },
    quote(b, { text, page }) { if (!text?.trim()) return null; (b.quotes = b.quotes || []).push({ text: text.trim(), page: page || null, date: today() }); return "Passage copied into the commonplace book"; },
    unquote(b, { index }) { b.quotes?.splice(index, 1); return "Passage removed"; },
    pin(b) {
      b.priority = !b.priority;
      b.priorityOrder = b.priority ? Math.max(0, ...books.filter(x => x.priority).map(x => x.priorityOrder || 0)) + 1 : null;
      return b.priority ? "Pinned to the top of the queue" : "Unpinned";
    },
    edit(b, fields) {
      for (const [f, v] of Object.entries(fields)) if (FACTS.includes(f) && JSON.stringify(b[f] ?? null) !== JSON.stringify(v ?? null)) b.from = { ...b.from, [f]: "you" };
      Object.assign(b, fields); return "Saved changes";
    },
    fill(b, { facts, from }) {
      const set = Object.entries(facts || {}).filter(([f]) => FACTS.includes(f));
      if (!set.length) return null;
      for (const [f, v] of set) { b[f] = v; b.from = { ...b.from, [f]: typeof from === "string" ? from : from?.[f] || "catalogue" }; }
      return `Filled in ${set.length} detail${set.length === 1 ? "" : "s"} for “${short(b.title)}”`;
    },
    finished(b, { date }) {
      if (date && !FIN_RE.test(date)) return null;
      b.finishedDate = date || null;
      return date ? `“${short(b.title)}” finished ${fmtFinished(date)}` : `Cleared the finish date of “${short(b.title)}”`;
    },
    delete(b) { books = books.filter(x => x !== b); return `Removed “${short(b.title)}”`; },
  };

  function act(action, id, payload = {}) {
    if (action === "add") {
      const t = payload.title?.trim(), a = payload.author?.trim();
      if (!t || !a) return { ok: false, message: "A book needs a title and an author." };
      undoStack.push(JSON.stringify(books));
      const b = { id: slug(t, a), status: "recommended", rating: null, favorite: false, lists: [], ...payload, title: t, author: a };
      const target = b.status; b.status = "recommended";
      books.push(b);
      setStatus(b, target);
      delete b.beforeStart; // added straight to Reading now: Undo covers a mistake
      emit({ type: "add", id: b.id }); scheduleSave();
      return { ok: true, id: b.id, message: `Shelved “${short(t)}”` };
    }
    if (action === "import") { // many new books (exports.js), one change, one undo; books you already have are left as they are
      const key = sameBook, byKey = new Map(books.map(b => [key(b), b])), byIsbn = new Map(books.flatMap(b => (b.isbns || []).map(i => [i, b])));
      const fresh = [], gaps = []; // gaps: [your book, what the file knows] for books you have, when payload.fill
      for (const n of payload.books || []) {
        if (!n?.title?.trim() || !n?.author?.trim()) continue;
        const have = byKey.get(key(n)) || (n.isbns || []).map(i => byIsbn.get(i)).find(Boolean);
        if (have) {
          // only what your copy is missing: a finish date on a book you've read, stars on a book with none; never a change
          const add = {};
          if (have.status === "read" && n.status === "read" && !have.finishedDate && n.finishedDate) add.finishedDate = n.finishedDate;
          if (have.rating == null && n.rating && (have.status === "read" || have.status === "reading")) add.rating = n.rating;
          if (Object.keys(add).length) gaps.push([have, add]);
          continue;
        }
        byKey.set(key(n), n); (n.isbns || []).forEach(i => byIsbn.set(i, n));
        fresh.push(n);
      }
      const already = (payload.books || []).filter(n => n?.title?.trim() && n?.author?.trim()).length - fresh.length;
      const filled = payload.fill ? gaps : [];
      const nothing = already ? "You already have every book in that file." : "There were no books in that file.";
      if (payload.dry) return { ok: !!(fresh.length || gaps.length), message: fresh.length || gaps.length ? "" : nothing, added: fresh.length, already, books: fresh, fillable: gaps.length, gaps: gaps.map(([b, add]) => ({ id: b.id, title: b.title, ...add })) }; // what an import would do, changing nothing
      if (!fresh.length && !filled.length) return { ok: false, added: 0, already, fillable: gaps.length, message: nothing };
      undoStack.push(JSON.stringify(books));
      if (undoStack.length > 40) undoStack.shift();
      for (const [b, add] of filled) Object.assign(b, add);
      const ids = fresh.map(n => {
        // set straight in, not through setStatus: a read book keeps its own finish date (or none), not today's
        const b = { status: "to-read", rating: null, favorite: false, lists: [], ...n, title: n.title.trim(), author: n.author.trim(), id: slug(n.title, n.author) };
        if (!STATUS[b.status]) b.status = "to-read";
        books.push(b); return b.id;
      });
      emit({ type: "import", ids: [...ids, ...filled.map(([b]) => b.id)] }); scheduleSave();
      const said = [fresh.length ? `Added ${fresh.length} book${fresh.length === 1 ? "" : "s"}` : "", filled.length ? `filled in ${filled.length} you already had` : ""].filter(Boolean).join(" and ");
      return { ok: true, added: fresh.length, filled: filled.length, already, ids, message: said.charAt(0).toUpperCase() + said.slice(1) };
    }
    if (action === "restore") { // a downloaded copy of a library (backup.js), one change, one undo
      const { books: from = [], mode = "add", dry = false } = payload;
      // two books are one if they share an id, a catalogue record, an ISBN, or a title and author
      const marks = b => ["id " + b.id, "ref " + b.ref, "key " + sameBook(b), ...(b.isbns || []).map(i => "isbn " + i)].filter(m => !m.endsWith(" undefined"));
      const known = list => { const s = new Set(list.flatMap(marks)); return b => marks(b).some(m => s.has(m)); };
      const here = known(books), there = known(from);
      const fresh = from.filter(b => !here(b)), gone = books.filter(b => !there(b));
      const same = JSON.stringify(books) === JSON.stringify(from.map(b => ({ lists: [], ...b })));
      const count = { added: fresh.length, already: from.length - fresh.length, gone: gone.length, same };
      if (dry) return { ok: !same, ...count, books: fresh, lost: gone };
      const coming = mode === "replace" ? from : fresh;
      if (!coming.length || same) return { ok: false, ...count, message: same ? "Your library already matches that copy." : "You already have every book in that copy." };
      undoStack.push(JSON.stringify(books));
      if (undoStack.length > 40) undoStack.shift();
      if (mode === "replace") books = [];
      const taken = new Set(books.map(b => b.id)), ids = [];
      for (const n of coming) {
        const b = { lists: [], ...structuredClone(n) };
        if (typeof b.id !== "string" || !b.id || taken.has(b.id)) b.id = slug(b.title, b.author); // two books never share an id
        taken.add(b.id); ids.push(b.id); books.push(b);
      }
      emit({ type: "restore", ids }); scheduleSave();
      const n = `${ids.length} book${ids.length === 1 ? "" : "s"}`;
      return { ok: true, ...count, ids, message: mode === "replace" && count.already + count.gone ? `Your library is back to that copy: ${n}` : `Restored ${n}` };
    }
    if (Array.isArray(id)) { // one change, one undo, for many books
      const fn = ACTIONS[action], bs = id.map(get).filter(Boolean);
      if (!fn || !bs.length) return { ok: false, message: "Pick some books first." };
      undoStack.push(JSON.stringify(books));
      if (undoStack.length > 40) undoStack.shift();
      bs.forEach(b => fn(b, payload.byId ? payload.byId[b.id] || {} : payload)); // byId: a different payload for each book
      emit({ type: action, ids: id }); scheduleSave();
      const n = `${bs.length} book${bs.length === 1 ? "" : "s"}`;
      return { ok: true, message: action === "finished" ? (payload.date ? `${n} finished ${fmtFinished(payload.date)}` : `Cleared the finish date of ${n}`)
        : action === "fill" ? `Added details to ${n}` : `${n} moved` };
    }
    const b = get(id), fn = ACTIONS[action];
    if (!b || !fn) return { ok: false, message: "That book isn't on any shelf." };
    const before = JSON.stringify(books);
    const message = fn(b, payload);
    if (message === null) return { ok: false };
    undoStack.push(before);
    if (undoStack.length > 40) undoStack.shift();
    emit({ type: action, id }); scheduleSave();
    return { ok: true, message };
  }

  function undo() {
    if (!undoStack.length) return false;
    books = JSON.parse(undoStack.pop());
    emit({ type: "undo" }); scheduleSave();
    return true;
  }

  function stats() {
    const read = books.filter(b => b.status === "read");
    const rated = read.filter(b => b.rating);
    const days = {};
    for (const b of books) {
      const L = b.progressLog || [];
      for (let i = 1; i < L.length; i++) { const d = L[i].page - L[i - 1].page; if (d > 0) days[L[i].date] = (days[L[i].date] || 0) + d; }
      for (const s of b.sessions || []) if (!L.length) days[s.date] = (days[s.date] || 0) + Math.max(0, s.to - s.from);
    }
    const minutes = books.reduce((s, b) => s + (b.sessions || []).reduce((m, x) => m + x.minutes, 0), 0);
    let streak = 0;
    for (let d = new Date(); ; d.setDate(d.getDate() - 1)) {
      const k = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
      if (days[k]) streak++; else if (streak || k !== today()) break;
    }
    return {
      read: read.length,
      pages: read.reduce((s, b) => s + (b.pages || 0), 0),
      authors: new Set(read.map(b => b.author)).size,
      avg: rated.length ? rated.reduce((s, b) => s + b.rating, 0) / rated.length : null,
      unrated: read.length - rated.length,
      days, minutes, streak,
      finishedThisYear: read.filter(b => (finishedOn(b) || "").startsWith(String(new Date().getFullYear()))).length,
    };
  }

  return {
    all: () => books,
    get,
    act,
    undo,
    canUndo: () => undoStack.length > 0,
    subscribe: fn => (subs.add(fn), () => subs.delete(fn)),
    stats,
    flush,
  };
}

// --- store adapters -------------------------------------------------------
// Where the library is loaded from and saved to lives in source.js. This one is for tests: it remembers, and keeps nothing.
export const memoryStore = () => ({ saved: null, async save(books) { this.saved = books.length; } });
