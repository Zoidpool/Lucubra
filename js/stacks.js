// The stacks: a built-in list of well-known books (data/stacks.json, made by tools/stacks_build.py from
// Open Library and Wikidata, both CC0), searched in the page without asking anyone.
// Interface: createStacks({ load }) -> { search, find, size }
//   load: () => Promise<the stacks.json object>; called once, the first time it's needed.
//   search(text, { limit }) -> Promise<record[]>   every word must start a word of the title or author; most-read first
//   find({ title, author }) -> Promise<record|null> the book with this title (ignoring "the" and subtitles) by this author
//   size() -> Promise<number>
// stacksInWorker({ url, worker }) -> the same three, answered by a background worker (js/stacks-worker.js): opening 95,000 books
//   takes over a second, which froze the page when it was done here. Where a worker can't start, they are searched in the page.
// Records have the catalogue's shape (title, author, year, pages, series, seriesIndex, seriesIds, ids, from),
// with from = "stacks" for every fact, so the catalogue can rank them below a live answer.

const fold = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
const bare = t => fold(String(t ?? "").split(/\s*[:(]\s*|\s+-\s+/)[0]).replace(/^(the|a|an) /, "");
const surname = a => fold(String(a ?? "").split(/,| and | & /)[0]).split(" ").filter(w => w.length > 1).pop() || "";

export function createStacks({ load }) {
  let ready = null;
  const open = () => (ready ||= Promise.resolve(load()).then(data => {
    const books = data.books.map(([title, au, year, pages, olid, wd, si, sidx]) => ({ title, au, year, pages, olid, wd, si, sidx }));
    const hay = books.map(b => " " + fold(b.title + " " + b.au.map(i => data.authors[i]).join(" ")));
    const byTitle = new Map();
    books.forEach((b, i) => { const k = bare(b.title); if (!byTitle.has(k)) byTitle.set(k, []); byTitle.get(k).push(i); });
    return { data, books, hay, byTitle };
  }));
  const record = ({ data }, b) => {
    const r = { title: b.title, author: data.authors[b.au[0]] ?? null, year: b.year ?? null, pages: b.pages ?? null, ids: {}, from: {} };
    if (b.olid) r.ids.openlibrary = b.olid;
    if (b.wd) r.ids.wikidata = b.wd;
    if (b.si >= 0) {
      const [name, wd] = data.series[b.si];
      r.series = name; if (b.sidx != null) r.seriesIndex = b.sidx;
      if (wd) r.seriesIds = { wikidata: wd };
    }
    for (const f of ["title", "author", "year", "pages", "series", "seriesIndex", "seriesIds"]) if (r[f] != null) r.from[f] = "stacks";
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
export const pageStacks = url => createStacks({ load: () => getStacks(url) });

export function stacksInWorker({ url, worker = () => new Worker(new URL("./stacks-worker.js?v=f9e98714a1", import.meta.url), { type: "module" }), fallback = () => pageStacks(url) }) {
  let w = null, here = null, n = 0;
  const waiting = new Map(); // id -> { ask: [what, args], ok, no }
  const inPage = ([what, args]) => (here ||= fallback())[what](...args);
  // the worker couldn't start or broke: answer everything still waiting, and all that follows, in the page
  const giveUp = () => { w?.terminate?.(); w = null; here ||= fallback(); for (const q of waiting.values()) inPage(q.ask).then(q.ok, q.no); waiting.clear(); };
  const ask = (...a) => {
    if (here) return inPage(a);
    if (!w) {
      try { w = worker(); } catch { giveUp(); return inPage(a); }
      w.onmessage = e => { const q = waiting.get(e.data.id); if (!q) return; waiting.delete(e.data.id); "error" in e.data ? q.no(new Error(e.data.error)) : q.ok(e.data.answer); };
      w.onerror = e => { e.preventDefault?.(); giveUp(); };
    }
    return new Promise((ok, no) => { const id = ++n; waiting.set(id, { ask: a, ok, no }); w.postMessage({ id, url, what: a[0], args: a[1] }); });
  };
  return { search: (...args) => ask("search", args), find: (...args) => ask("find", args), size: () => ask("size", []) };
}
