// Query: what part of the library you're looking at, and how it's arranged. The one place that knows the facets:
// their values, what each value is called (in the sentence, on a pill, in the panel), and which books it keeps.
// Interface:
//   FACETS, GROUPS, SORTS, VIEWS      the vocabulary
//   ERAS, LENS                        the era and length bands (the colour key uses the same ones)
//   context(books, { covers, tasteFor, colours }) -> ctx     what tests need to know about books: years, pages, series
//                                     started, colour order (in the colour mode `colours`, the state's cb)
//   matches(k, book, value, ctx)      one facet's test; several values ("a|b") match any of them
//   phrase(k, value, books)           how the sentence says it: "on the Epic Fantasy or Science Fiction shelves"
//   label(k, value, books)            how a pill or chip says it: "Epic Fantasy +1"
//   BAR, SECTIONS                     which facets sit in the filter bar, and the panel's sections
//   vals, toggle, MULTI               reading and changing several values
//   and(xs)                           say a list: "A, B and C"
//   (state.top and state.fold, the shelf arrangement, belong to js/arrange.js; run() leaves them alone)
//   sortOf(state) -> { key, rev, phrase }      sortFor(s) -> the sort a list of books starts with
//   fromHash(str) -> state, toHash(state) -> str     state is a plain object: { s, c, a, era, len, st, react, fv, nt, l, ser, fin, q, g, o, od, v, ax, cb, ar, cv }
//   run(books, state, { covers, tasteFor }) -> { items, groups: [{ label, books }], counts: { facet: { c: { value: n }, opts } }, total, taste }
// Everything is pure: same books, state and helpers, same answer. Nothing is kept between calls.
import { finishedOn, ownFinish, finishDates, hasRead, fmtFinished, STATUS, COPIES, MONTHS, ownKind } from "./library.js?v=e641803c3d";
import { LISTS } from "./taste.js?v=e641803c3d";

const norm = s => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const Y = new Date().getFullYear();
export const and = xs => xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1];
const or = xs => xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " or " + xs[xs.length - 1];

// ---------- bands: defined once ----------
export const ERAS = [
  { k: "old", label: "Before 1800", phrase: "written before 1800", test: y => y < 1800 },
  { k: "c19", label: "The 1800s", phrase: "from the 1800s", test: y => y >= 1800 && y < 1900 },
  { k: "early", label: "1900 to 1945", phrase: "from 1900 to 1945", test: y => y >= 1900 && y < 1945 },
  { k: "post", label: "1945 to 1999", phrase: "from 1945 to 1999", test: y => y >= 1945 && y < 2000 },
  { k: "now", label: "This century", phrase: "from this century", test: y => y >= 2000 },
];
export const eraKey = y => y == null || y === "" ? "" : ERAS.find(e => e.test(+y))?.k || "";
export const LENS = [
  { k: "short", label: "Under 250 pages", phrase: "under 250 pages", test: p => p < 250 },
  { k: "mid", label: "250 to 500 pages", phrase: "of 250 to 500 pages", test: p => p >= 250 && p <= 500 },
  { k: "long", label: "Over 500 pages", phrase: "over 500 pages", test: p => p > 500 },
];
export const lenKey = p => !p ? "" : LENS.find(e => e.test(p))?.k || "";

// ---------- facets ----------
// options(books) -> [[value, phrase, label]]; test(book, value, ctx); many(values, phrases, labels) says several values at once.
// of(book): the values a book has, for facets with a value per shelf, author, year or list: run() then counts them in one pass
// over the books instead of one pass per value (400 authors x 900 books was half the time of every click, 23 Dec 2026).
// bar: shown in the filter bar even when unset. section: where the panel puts it. multi: several values may be picked.
// name(v): the option for a value no book has now (from an address or a saved view). pick(xs, v): how a click changes the values,
// where that is more than adding or removing one. part(v): a value inside another one (a month in its year). find: the search box's words.
const opt = (v, phrase, label) => [v, phrase, label];
// Finished: "2026", "2026-10", "2026-00" (that year, month not set) or "none" (read, with no date yet)
const undated = b => b.status === "read" && !ownFinish(b), finMonth = d => `${d.slice(0, 4)}-${+d.slice(5, 7) ? d.slice(5, 7) : "00"}`;
const finIs = (d, v) => v.length === 4 ? d.startsWith(v) : finMonth(d) === v;
const finWhen = v => v.length === 4 ? v : v.endsWith("-00") ? `${v.slice(0, 4)}, month not set` : `${MONTHS[+v.slice(5, 7) - 1]} ${v.slice(0, 4)}`;
const finOpt = v => v === "none" ? opt(v, "with no finish date yet", "No finish date yet") : !/^\d{4}(-(0\d|1[0-2]))?$/.test(v) ? opt(v, v, v)
  : opt(v, +v === Y ? "finished this year" : `finished in ${finWhen(v)}`, `Finished in ${finWhen(v)}`);
export const FACETS = {
  s: {
    label: "Which books", def: "read", bar: true, section: "books",
    options: () => [opt("all", "every book in the house", "Every book"), opt("read", "books I've read", STATUS.read), opt("reading", "what I'm reading", "Reading now"),
      opt("to-read", "my up-next pile", STATUS["to-read"]), opt("down", "books I've put down for now", "Put down for now"), opt("recommended", "my wishlist", STATUS.recommended), opt("pile", "anything I could read next", "Up next and wishlist"),
      opt("fav", "my favourites", "Favourites"), opt("unrated", "reads waiting for stars", "Waiting for stars"), opt("dropped", "books I dropped", STATUS.dropped), opt("dismissed", "books that aren't for me", STATUS.dismissed)],
    test: (b, v) => v === "all" ? b.status !== "dismissed" : v === "pile" ? b.status === "to-read" || b.status === "recommended" : v === "fav" ? !!b.favorite
      : v === "unrated" ? b.status === "read" && !b.rating : v === "down" ? b.status === "to-read" && !!b.putDown : v === "read" ? hasRead(b) : b.status === v, // a book you're reading again is still one you've read
  },
  c: { label: "Shelf", any: "on every shelf", anyLabel: "Every shelf", bar: true, section: "books", multi: true, search: true,
    of: b => [b.category || "Other"], options: bs => uniq(bs.map(b => b.category || "Other")).map(c => opt(c, `on the ${c} shelf`, c)), test: (b, v) => (b.category || "Other") === v,
    many: vs => `on the ${or(vs)} shelves` },
  a: { label: "Author", any: "by anyone", anyLabel: "Any author", find: "Find an author", bar: true, section: "books", multi: true, search: true,
    of: b => [b.author], options: bs => uniq(bs.map(b => b.author).filter(Boolean)).map(a => opt(a, `by ${a}`, a)), test: (b, v) => b.author === v, many: vs => `by ${or(vs)}` },
  st: { label: "Stars", any: "with any rating", bar: true, section: "reading",
    options: () => [opt("5", "rated five stars", "Five stars"), opt("4.5", "rated 4.5 or more", "4.5 stars or more"), opt("4", "rated four or more", "Four stars or more"),
      opt("3.5", "rated 3.5 or more", "3.5 stars or more"), opt("3", "rated three or less", "Three or less"), opt("0", "not yet rated", "No stars yet")],
    test: (b, v) => v === "0" ? !b.rating : v === "3" ? b.rating > 0 && b.rating <= 3 : (b.rating || 0) >= +v },
  fin: { label: "Finished", any: "finished any time", bar: true, section: "reading", multi: true, find: "Find a year", name: finOpt, part: v => /^\d{4}-/.test(v),
    // a book read more than once is found in every year and month you finished it
    of: b => { const ds = finishDates(b), own = ds.length < 2 ? ds.flatMap(d => [d.slice(0, 4), finMonth(d)]) : [...new Set(ds.flatMap(d => [d.slice(0, 4), finMonth(d)]))]; if (undated(b)) own.push("none"); return own; },
    // the years first (newest first), then "no date yet", then the months
    options: bs => { const ys = new Set(), ms = new Set(); let none = false;
      for (const b of bs) { for (const d of finishDates(b)) { ys.add(d.slice(0, 4)); ms.add(finMonth(d)); } if (undated(b)) none = true; }
      return [...[...ys].sort().reverse(), ...(none ? ["none"] : []), ...[...ms].sort().reverse()].map(finOpt); },
    test: (b, v) => v === "none" ? undated(b) : finishDates(b).some(d => finIs(d, v)),
    // a month narrows its year, the year takes its months back in
    pick: (xs, v) => xs.includes(v) ? xs.filter(x => x !== v) : v === "none" ? [...xs, v] : [...xs.filter(x => v.length === 4 ? !x.startsWith(v + "-") : x !== v.slice(0, 4)), v],
    many: vs => { const ds = vs.filter(v => v !== "none"); return or([...(ds.length ? [`finished in ${or(ds.map(finWhen))}`] : []), ...(vs.includes("none") ? ["with no finish date yet"] : [])]); } },
  react: { label: "How it landed", any: "however it landed", section: "reading", multi: true,
    options: () => [opt("loved", "that I loved", "Loved it"), opt("fine", "that were fine", "It was fine"), opt("not-for-me", "that weren't for me", "Not for me")],
    test: (b, v) => b.reaction === v },
  own: { label: "Owned", any: "owned or not", section: "reading", multi: true,
    many: (vs, ps) => vs.includes("none") ? or(ps) : "that I own " + or(ps.map(p => p.replace(/^that I own /, ""))),
    options: () => [opt("print", "that I own in print", "In print"), opt("digital", "that I own digitally", "Digital (e-book or audio)"),
      opt("ebook", "that I own as an e-book", "E-book"), opt("audio", "that I own as an audiobook", "Audiobook"), opt("both", "that I own both in print and digitally", "Both print and digital"), opt("none", "that I don't own", "Not owned")],
    // picked from the colour key ("Show only …"), so they match one colour exactly; the menu lists one only while it's picked
    name: v => ({ "print-only": opt(v, "that I own only in print", "Only in print"), "ebook-only": opt(v, "that I own as an e-book but not in print", "E-book, not in print"),
      "audio-only": opt(v, "that I own only as an audiobook", "Only as an audiobook") }[v]),
    test: (b, v) => { const c = (b.copies || []).filter(x => COPIES[x]); return v === "none" ? !c.length : v === "digital" ? c.some(x => x !== "print")
      : v === "both" || v.endsWith("-only") ? ownKind(b) === v.replace("-only", "") : c.includes(v); } },
  fv: { label: "Favourites", any: "favourite or not", section: "reading", options: () => [opt("1", "marked as a favourite", "Favourites")], test: b => !!b.favorite },
  nt: { label: "My notes", any: "with or without notes", section: "reading", options: () => [opt("1", "with my notes", "With my notes"), opt("0", "without notes", "Without notes")],
    test: (b, v) => !!(b.thoughts || (b.quotes || []).length) === (v === "1") },
  ser: { label: "Series", any: "in or out of a series", section: "books",
    options: () => [opt("started", "from a series I've started", "Series I've started"), opt("any", "that belong to a series", "In a series"), opt("none", "that stand alone", "Standalones")],
    test: (b, v, ctx) => v === "none" ? !b.series : v === "any" ? !!b.series : !!b.series && ctx.started.has(b.series) },
  l: { label: "Great-books list", any: "on any list", section: "books", multi: true,
    of: b => new Set(b.lists || []), options: bs => uniq(bs.flatMap(b => b.lists || [])).map(l => opt(l, `on the ${LISTS[l] || l} list`, LISTS[l] || l)), test: (b, v) => (b.lists || []).includes(v),
    many: (vs, ps, ls) => `on the ${or(ls)} lists` },
  len: { label: "Length", any: "of any length", section: "book", multi: true, options: () => LENS.map(e => opt(e.k, e.phrase, e.label)), test: (b, v, ctx) => lenKey(ctx.pages(b)) === v },
  era: { label: "Era", any: "from any era", section: "book", multi: true, options: () => ERAS.map(e => opt(e.k, e.phrase, e.label)), test: (b, v, ctx) => eraKey(ctx.year(b)) === v },
  q: { label: "Words", any: "", text: true, test: (b, v) => norm([b.title, b.author, b.series, b.category, b.thoughts].join(" ")).includes(norm(v).trim()) },
};
export const OPTIONAL = ["a", "era", "len", "st", "react", "own", "fv", "nt", "l", "ser", "fin", "q"];
export const MULTI = new Set(Object.keys(FACETS).filter(k => FACETS[k].multi));
export const BAR = Object.keys(FACETS).filter(k => FACETS[k].bar);
export const SECTIONS = [["The books", "books"], ["My reading", "reading"], ["The book itself", "book"]]
  .map(([title, id]) => [title, Object.keys(FACETS).filter(k => FACETS[k].section === id)]);

export const vals = (k, v) => v == null || v === "" ? [] : MULTI.has(k) ? String(v).split("|") : [String(v)];
export const matches = (k, b, v, ctx) => { const xs = vals(k, v); return !xs.length || xs.some(x => FACETS[k].test(b, x, ctx)); };
// toggle one value in a multi facet (or set it, in a single-value one)
export const toggle = (k, cur, v) => { if (!MULTI.has(k) || v === "") return cur === v ? "" : v; const xs = vals(k, cur); if (FACETS[k].pick) return FACETS[k].pick(xs, v).join("|"); const i = xs.indexOf(v); i < 0 ? xs.push(v) : xs.splice(i, 1); return xs.join("|"); };

const find = (k, v, books) => (FACETS[k].options(books || []).find(o => o[0] === v)) || FACETS[k].name?.(v) || opt(v, v, v);
export function phrase(k, v, books) {
  if (k === "q") return `containing “${v}”`;
  const xs = vals(k, v), os = xs.map(x => find(k, x, books));
  if (xs.length < 2) return os[0]?.[1] ?? "";
  const F = FACETS[k];
  // most shelves picked (Mix shelves): say which are left out, not the long list of those kept
  if (k === "c" && books) {
    const left = F.options(books).map(o => o[0]).filter(x => !xs.includes(x));
    if (left.length && left.length < xs.length) return `on every shelf except ${and(left)}`;
  }
  return F.many ? F.many(xs, os.map(o => o[1]), os.map(o => o[2])) : or(os.map(o => o[1]));
}
export function label(k, v, books) {
  const xs = vals(k, v); if (!xs.length) return FACETS[k].label;
  return find(k, xs[0], books)[2] + (xs.length > 1 ? ` +${xs.length - 1}` : "");
}

// ---------- groups and sorts: each takes the run's context (years, pages, taste, colour rank) as its last argument ----------
export const GROUPS = {
  shelf: ["grouped by shelf", b => b.category || "Other"],
  author: ["grouped by author", b => b.author || "Unknown"],
  series: ["grouped by series", b => b.series || "Standalones"],
  decade: ["grouped by when they were written", (b, x) => { const y = x.year(b); return y == null ? "Undated" : y < 1500 ? "Before 1500" : y < 1800 ? "1500 to 1799" : y < 1900 ? "The 1800s" : `The ${Math.floor(y / 10) * 10}s`; }],
  stars: ["grouped by stars", b => b.rating ? `${+(+b.rating).toFixed(2)} star${b.rating > 1 ? "s" : ""}` : "No stars yet"],
  finished: ["grouped by when I finished them", (b, x) => fmtFinished(x.fin(b), "month") || "No finish date yet"],
  size: ["grouped by size", (b, x) => SIZE.find(([, , t]) => t(x.pages(b)))[0]],
  none: ["in one long run", () => ""],
};
// size bands, slim to doorstopper (the last catches books with no page count)
const SIZE = [["Slim, under 200 pages", 0, p => p && p < 200], ["200 to 350 pages", 1, p => p >= 200 && p < 350], ["350 to 500 pages", 2, p => p >= 350 && p < 500],
  ["500 to 800 pages", 3, p => p >= 500 && p < 800], ["Doorstoppers, 800 pages and up", 4, p => p >= 800], ["Page count unknown", 5, () => true]];

const byTitle = (a, b) => a.title.localeCompare(b.title);
const by = (get, desc) => (a, b) => { const x = get(a), y = get(b); return x < y ? (desc ? 1 : -1) : x > y ? (desc ? -1 : 1) : 0; };
const STO = ["reading", "to-read", "read", "recommended", "dropped", "dismissed"];
// [phrase, compare(a, b, ctx), phrase when reversed (od=r), has(book, ctx)]: books without the value stay at the end either way
export const SORTS = {
  smart: ["best match for me first", (a, b, x) => x.taste(b).score - x.taste(a).score || byTitle(a, b), "weakest match first"],
  finished: ["newest finished first", (a, b, x) => by(x.fin, true)(a, b) || byTitle(a, b), "oldest finished first", (b, x) => !!x.fin(b)],
  rating: ["highest rated first", (a, b) => (b.rating || 0) - (a.rating || 0) || byTitle(a, b), "lowest rated first", b => !!b.rating],
  old: ["oldest written first", (a, b, x) => x.year(a) - x.year(b) || byTitle(a, b), "newest written first", (b, x) => x.year(b) != null],
  long: ["longest first", (a, b, x) => x.pages(b) - x.pages(a) || byTitle(a, b), "shortest first", (b, x) => !!x.pages(b)],
  series: ["in series order", (a, b) => (a.series || "~").localeCompare(b.series || "~") || (parseFloat(a.seriesIndex) || 0) - (parseFloat(b.seriesIndex) || 0) || (a.author || "").localeCompare(b.author || "") || byTitle(a, b), "series order, backwards", b => !!b.series],
  colour: ["sorted into a spectrum", (a, b, x) => x.rank(a) - x.rank(b) || byTitle(a, b), "spectrum, reversed"],
  title: ["by title, A to Z", byTitle, "by title, Z to A"],
  author: ["by author, A to Z", (a, b) => (a.author || "").split(" ").pop().localeCompare((b.author || "").split(" ").pop()) || byTitle(a, b), "by author, Z to A"],
  status: ["by status, reading first", (a, b) => STO.indexOf(a.status) - STO.indexOf(b.status) || byTitle(a, b), "by status, not for me first"],
};
// old names kept so saved views and links still work: they are another sort, reversed
const ALIAS = { new: "old", short: "long" };
export const SORT_KEYS = Object.keys(SORTS);
export const sortOf = st => { const key = ALIAS[st.o] || (SORTS[st.o] ? st.o : "title"), rev = !!ALIAS[st.o] !== (st.od === "r"); return { key, rev, phrase: SORTS[key][rev ? 2 : 0] }; };
function order(items, st, x) {
  const { key, rev } = sortOf(st), [, cmp, , has] = SORTS[key];
  const yes = has ? items.filter(b => has(b, x)) : items.slice(), no = has ? items.filter(b => !has(b, x)) : [];
  yes.sort(rev ? (a, b) => cmp(b, a, x) : (a, b) => cmp(a, b, x)); no.sort(byTitle);
  return yes.concat(no);
}
export const VIEWS = { shelf: "Shelf", covers: "Covers", index: "Index", time: "Timeline" };

function uniq(xs) { const m = new Map(); for (const x of xs) m.set(x, (m.get(x) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).map(x => x[0]); }

// each list of books has its own first sort; picking a list without a sort (in the address or a click) uses it
const SORT_FOR = { read: "finished", unrated: "finished", fav: "rating", all: "title", dropped: "title", dismissed: "title", reading: "title" };
export const sortFor = s => SORT_FOR[s] || "smart";
export const defaults = s => ({ s: "read", g: "shelf", o: sortFor(s), v: "shelf" });
export function fromHash(str) {
  const p = new URLSearchParams(String(str || "").replace(/^#/, "")), st = {};
  for (const [k, v] of p) st[k] = v;
  return { ...defaults(st.s || "read"), ...st };
}
export function toHash(st) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(st)) if (v != null && v !== "") p.set(k, v);
  return p.toString();
}

// What tests, groups and sorts need to know beyond a book's own fields. Taste is computed once per book per context.
// fin: the finish date a book stands under: its latest, or the latest that fits the years and months asked for.
export function context(books, { covers, tasteFor, colours, fin } = {}) {
  const seen = new Map(), asked = vals("fin", fin).filter(v => v !== "none");
  return {
    fin: b => (asked.length && b.reads && finishDates(b).filter(d => asked.some(v => finIs(d, v))).sort().pop()) || finishedOn(b),
    year: b => covers ? covers.yearOf(b) : b.year ?? null,
    pages: b => covers ? covers.pagesOf(b) : b.pages || null,
    rank: b => covers?.codes ? covers.codes.rank(b, colours) : 0,
    taste: b => { if (!tasteFor) return { score: 0 }; if (!seen.has(b.id)) seen.set(b.id, tasteFor(b)); return seen.get(b.id); },
    started: new Set(books.filter(b => b.series && (hasRead(b) || b.status === "reading")).map(b => b.series)),
  };
}

export function run(books, st, helpers = {}) {
  const ctx = context(books, { ...helpers, colours: st.cb, fin: st.fin });
  const active = Object.keys(FACETS).filter(k => st[k] != null && st[k] !== "");
  // facet counts: each facet counted against all the *other* filters, so you can see what a change would give.
  // One pass sorts the books out: `hits` pass every filter; base[k] also has those that only filter k turns away.
  const hits = [], base1 = Object.fromEntries(active.map(k => [k, []]));
  for (const b of books) {
    let miss = null, n = 0;
    for (const k of active) if (!matches(k, b, st[k], ctx)) { miss = k; if (++n > 1) break; }
    if (!n) { hits.push(b); for (const k of active) base1[k].push(b); } else if (n === 1) base1[miss].push(b);
  }
  const counts = {};
  for (const k of Object.keys(FACETS)) {
    const f = FACETS[k]; if (f.text) continue;
    const base = base1[k] || hits, opts = f.options(base.length ? base : books), c = {};
    if (f.name && !f.of) for (const v of vals(k, st[k])) if (!opts.some(o => o[0] === v) && f.name(v)) opts.push(f.name(v)); // a picked value the menu doesn't list can still be unpicked there
    if (f.of) {
      const n = new Map();
      for (const b of base) for (const v of f.of(b)) n.set(v, (n.get(v) || 0) + 1);
      for (const [v] of opts) c[v] = n.get(v) || 0;
    } else for (const [v] of opts) c[v] = base.reduce((n, b) => n + (f.test(b, v, ctx) ? 1 : 0), 0);
    c[""] = base.length;
    counts[k] = { c, opts: opts.filter(([v]) => c[v] > 0 || vals(k, st[k]).includes(v)) };
  }
  const items = order(hits, st, ctx);
  const gk = (GROUPS[st.g] || GROUPS.none)[1], m = new Map();
  for (const b of items) { const k = gk(b, ctx); if (!m.has(k)) m.set(k, []); m.get(k).push(b); }
  const groups = [...m].map(([label, bs]) => ({ label, books: bs }));
  if (st.g === "finished") groups.sort((a, b) => (ctx.fin(b.books[0]) || "").localeCompare(ctx.fin(a.books[0]) || ""));
  else if (st.g === "decade") groups.sort((a, b) => (ctx.year(a.books[0]) ?? 1e4) - (ctx.year(b.books[0]) ?? 1e4));
  else if (st.g === "size") groups.sort((a, b) => SIZE.find(x => x[0] === a.label)[1] - SIZE.find(x => x[0] === b.label)[1]);
  else if (st.g === "stars") groups.sort((a, b) => (parseFloat(b.label) || 0) - (parseFloat(a.label) || 0));
  else if (st.g === "series") groups.sort((a, b) => (a.label === "Standalones") - (b.label === "Standalones") || b.books.length - a.books.length);
  else if (st.g !== "none") groups.sort((a, b) => b.books.length - a.books.length || a.label.localeCompare(b.label));
  return { items, groups, counts, total: items.length, taste: ctx.taste, fin: ctx.fin };
}
