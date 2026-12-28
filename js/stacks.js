// The stacks: a built-in list of well-known books (data/stacks.json, made by tools/stacks_build.py from
// Open Library, whose data is open for reuse, and Wikidata, CC0), searched in the page without asking anyone.
// Interface: createStacks({ load, isbns }) -> { search, find, size }
//   load: () => Promise<the stacks.json object>; called once, the first time it's needed.
//   isbns: () => Promise<ArrayBuffer | null>; optional, data/isbns.bin (tools/isbns_build.py): one ISBN per book, in the same order.
//     Asked for with the list. Missing, or made for another list: the books simply come without an ISBN.
// isbnsFor(buffer, books) -> (i => isbn13 | null)   reads that file
//   search(text, { limit }) -> Promise<record[]>   every word must start a word of the title or author; most-read first
//   find({ title, author }) -> Promise<record|null> the book with this title (ignoring "the" and subtitles) by this author
//   size() -> Promise<number>
// stacksInWorker({ url, isbns, worker }) -> the same three, answered by a background worker (js/stacks-worker.js): opening 95,000 books
//   takes over a second, which froze the page when it was done here. Where a worker can't start, they are searched in the page.
// Records have the catalogue's shape (title, author, year, pages, series, seriesIndex, seriesIds, ids, from),
// with from = "stacks" for every fact, so the catalogue can rank them below a live answer.

const fold = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
const bare = t => fold(String(t ?? "").split(/\s*[:(]\s*|\s+-\s+/)[0]).replace(/^(the|a|an) /, "");
const surname = a => fold(String(a ?? "").split(/,| and | & /)[0]).split(" ").filter(w => w.length > 1).pop() || "";

export function isbnsFor(buf, books) {
  if (!buf || buf.byteLength !== (books.length + 2) * 4) return () => null;
  const n = new DataView(buf), at = i => n.getUint32(i * 4, true);
  let check = 0x811c9dc5;
  for (const b of books) for (let i = 0; i < b.olid.length; i++) check = Math.imul(check ^ b.olid.charCodeAt(i), 0x01000193);
  if (at(1) !== books.length || at(0) !== check >>> 0) return () => null;
  return i => {
    const v = at(i + 2); if (!v) return null;
    const d = (v > 1e9 ? "979" : "978") + String((v - 1) % 1e9).padStart(9, "0");
    return d + ((10 - ([...d].reduce((s, c, k) => s + c * (k % 2 ? 3 : 1), 0) % 10)) % 10);
  };
}

export function createStacks({ load, isbns = null }) {
  let ready = null;
  const open = () => (ready ||= Promise.all([load(), (async () => isbns?.())().catch(() => null)]).then(([data, codes]) => {
    const books = data.books.map(([title, au, year, pages, olid, wd, si, sidx]) => ({ title, au, year, pages, olid, wd, si, sidx }));
    const codeOf = isbnsFor(codes, books); books.forEach((b, i) => { b.i = i; });
    const hay = books.map(b => " " + fold(b.title + " " + b.au.map(i => data.authors[i]).join(" ")));
    const byTitle = new Map();
    books.forEach((b, i) => { const k = bare(b.title); if (!byTitle.has(k)) byTitle.set(k, []); byTitle.get(k).push(i); });
    return { data, books, hay, byTitle, codeOf };
  }));
  const record = ({ data, codeOf }, b) => {
    const r = { title: b.title, author: data.authors[b.au[0]] ?? null, year: b.year ?? null, pages: b.pages ?? null, ids: {}, from: {} };
    if (b.olid) r.ids.openlibrary = b.olid;
    if (b.wd) r.ids.wikidata = b.wd;
    const code = codeOf(b.i); if (code) r.isbns = [code];
    if (b.si >= 0) {
      const [name, wd] = data.series[b.si];
      r.series = name; if (b.sidx != null) r.seriesIndex = b.sidx;
      if (wd) r.seriesIds = { wikidata: wd };
    }
    for (const f of ["title", "author", "year", "pages", "series", "seriesIndex", "seriesIds", "isbns"]) if (r[f] != null) r.from[f] = "stacks";
    return r;
  };

  async function search(text, { limit = 8 } = {}) {
    const words = fold(text).split(" ").filter(Boolean);
    if (!words.length || fold(text).length < 2) return [];
    const s = await open(), out = [];
    for (let i = 0; i < s.hay.length && out.length < limit; i++) if (words.every(w => s.hay[i].includes(" " + w))) out.push(record(s, s.books[i]));
    return out;
  }
  async function find({ title, author }) {
    if (!title) return null;
    const s = await open(), sn = surname(author);
    const hit = (s.byTitle.get(bare(title)) || []).map(i => s.books[i]).find(b => !sn || b.au.some(a => fold(s.data.authors[a]).split(" ").includes(sn)));
    return hit ? record(s, hit) : null;
  }
  return { search, find, size: async () => (await open()).books.length };
}

const getStacks = url => fetch(url).then(r => (r.ok ? r.json() : { authors: [], series: [], books: [] }));
export const pageStacks = (url, isbns) => createStacks({ load: () => getStacks(url), isbns: isbns ? () => fetch(isbns).then(r => (r.ok ? r.arrayBuffer() : null)) : null });

export function stacksInWorker({ url, isbns = null, worker = () => new Worker(new URL("./stacks-worker.js?v=e641803c3d", import.meta.url), { type: "module" }), fallback = () => pageStacks(url, isbns) }) {
  let w = null, here = null, n = 0;
  const waiting = new Map(); // id -> { ask: [what, args], ok, no }
  const inPage = ([what, args]) => (here ||= fallback())[what](...args);
  // the worker couldn't start, broke, or couldn't open the list (an app's worker may not reach the app's own files): answer everything still waiting, and all that follows, in the page
  const giveUp = () => { w?.terminate?.(); w = null; here ||= fallback(); for (const q of waiting.values()) inPage(q.ask).then(q.ok, q.no); waiting.clear(); };
  const ask = (...a) => {
    if (here) return inPage(a);
    if (!w) {
      try { w = worker(); } catch { giveUp(); return inPage(a); }
      w.onmessage = e => { const q = waiting.get(e.data.id); if (!q) return; if ("error" in e.data) return giveUp(); waiting.delete(e.data.id); q.ok(e.data.answer); };
      w.onerror = e => { e.preventDefault?.(); giveUp(); };
    }
    return new Promise((ok, no) => { const id = ++n; waiting.set(id, { ask: a, ok, no }); w.postMessage({ id, url, isbns, what: a[0], args: a[1] }); });
  };
  return { search: (...args) => ask("search", args), find: (...args) => ask("find", args), size: () => ask("size", []) };
}
