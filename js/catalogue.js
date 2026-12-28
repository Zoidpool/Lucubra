// Catalogue: what a book is, found from public sources and merged into one record.
// Interface:
//   createCatalogue({ fetch, cache, sources, googleKey, pace }) -> { find, search }
//   find({ isbn } | { title, author }) -> Promise<{ record, sure, alternatives, missed }>
//     record: { title, author, year, pages, series, seriesIndex, seriesIds, publisher, isbns, genres, language, ids, from } or null
//       year is the first publication; from says which source each fact came from ("openlibrary", "wikidata", "google").
//     sure: true when the match is certain (an ISBN hit, or the title and author both agree); false means "check it".
//     alternatives: other books it might be (light records), best first, for a "which one?" list.
//     missed: sources that couldn't be asked this time (offline, too many requests). A missed source is not an error:
//       the record comes from the others, and nothing is cached, so the next call tries again.
//   search(text, { limit }) -> Promise<record[]>   light records for an add-a-book list (from the stacks when they have it)
// Facts work this way round: Wikidata for the work (first year, series, genres), Open Library for the edition
// (pages, publisher, ISBNs, language) and the canonical title and author, Google Books for whatever is left.
// Every answer is plain data, so the same module can run in the page, in tests and on a server.
// Sources are asked at their own polite pace (pace, ms between requests); callers can just loop over find().
// When a source says "too many requests", its queue waits as long as it asks (up to a minute) and tries once more.
// Google Books needs an API key (googleKey): without one it gives no answers at all, so it is skipped.

import { isbn13 } from "./identity.js?v=8b8be10342";

const OL = "https://openlibrary.org/search.json";
const WD = "https://query.wikidata.org/sparql";
const GB = "https://www.googleapis.com/books/v1/volumes";
const PACE = { openlibrary: 1000, wikidata: 1000, google: 250 };
const TIMEOUT = 15000; // a request that hasn't answered by then counts as missed, so one slow query can't stall the queue
// years and page counts from outside sources are taken only as numbers, so they are safe to show in the page
const num = x => (x !== null && x !== "" && Number.isFinite(+x) ? +x : null);
const OL_FIELDS = "key,title,author_name,first_publish_year,number_of_pages_median,subject,editions,editions.key,editions.isbn,editions.publisher,editions.language,editions.title";

// ---- matching ----
const fold = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const words = s => fold(s).replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
export const shortTitle = t => String(t ?? "").split(/\s*[:(]\s*|\s+-\s+/)[0].trim();
const bare = t => words(shortTitle(t)).replace(/^(the|a|an) /, "");
const surname = a => words(String(a ?? "").split(/,| and | & /)[0]).split(" ").filter(w => w.length > 1).pop() || "";
const sameTitle = (a, b) => { const x = bare(a), y = bare(b); return !!x && !!y && (x === y || x.startsWith(y + " ") || y.startsWith(x + " ")); };
const byAuthor = (author, names) => { const s = surname(author); return !!s && (names || []).some(n => words(n).split(" ").includes(s)); };

// ---- tidying ----
// a name in another alphabet (Достоевский, 村上春樹), or the surname spelt another way (Dostoievski). Too loose alone: only for an exact
// title in an answer to a search by this author, where Open Library has already matched the author by any of their names
const maybeAuthor = (author, names) => { const s = surname(author); return !!s && (names || []).some(n => /[^\p{Script=Latin}\P{L}]/u.test(n) || words(n).split(" ").some(w => s.length > 4 && w.slice(0, 3) === s.slice(0, 3) && Math.abs(w.length - s.length) < 3)); };
const person = n => { const m = String(n ?? "").match(/^([^,]+),\s*([^,]+)$/); return m ? `${m[2]} ${m[1]}`.trim() : n ?? null; };
const LANG = { eng: "en", rum: "ro", ron: "ro", fre: "fr", fra: "fr", ger: "de", deu: "de", spa: "es", ita: "it", rus: "ru", por: "pt", pol: "pl", jpn: "ja" };
const NOISE = /^(fiction|nonfiction|non-fiction|literature|novel|novels|large type books|in library|accessible book|protected daisy|open_syllabus_project|history|translations?|.*\b(new york times|bestseller|reviewed|award|nyt|staff picks|readers?|book club|long now)\b.*|.*[=:,].*|.*\(.*\).*)$/i;
function tidyGenres(list) {
  const out = [], seen = new Set();
  for (const g of list) {
    const t = String(g).trim(), k = words(t);
    if (!t || NOISE.test(t) || seen.has(k) || t.length > 40) continue;
    seen.add(k); out.push(t.toLowerCase());
    if (out.length >= 10) break;
  }
  return out;
}
// The same publisher under many spellings ("Penguin Books", "Penguin Classics", "Penguin Books Ltd") reads as one.
export function tidyPublisher(p) {
  if (!p) return null;
  let s = String(p).replace(/\s*[\[(].*?[\])]\s*/g, " ").replace(/["“”]/g, "").replace(/\s+/g, " ").trim().replace(/^[\s,.;:]+|[\s,.;:]+$/g, "");
  s = s.replace(/,?\s*\b(inc|ltd|llc|plc|co|corp|corporation|limited|gmbh|s\.?a|s\.?r\.?l)\.?$/i, "").replace(/\s+(books|publishing|publishers|press|classics|group)$/i, m => (/press/i.test(m) ? m : "")).trim();
  return s || null;
}

// ---- the sources: each turns a clue into candidates in one shape ----
// candidate: { source, title, author, year, pages, series, seriesIndex, publisher, isbns, genres, language, id, olid }
const SOURCES = {
  async openlibrary(clue, get, { limit = 5 } = {}) {
    const q = clue.isbn ? { isbn: clue.isbn } : clue.q ? { q: clue.q } : { title: shortTitle(clue.title), author: clue.author };
    const url = OL + "?" + new URLSearchParams({ ...q, lang: "en", fields: OL_FIELDS, limit }).toString();
    const r = await get("openlibrary", url);
    return (r.docs || []).map(d => {
      const e = d.editions?.docs?.[0] || {};
      return {
        source: "openlibrary", id: d.key?.replace("/works/", ""), olid: d.key?.replace("/works/", ""),
        title: d.title, author: person(d.author_name?.[0]), authors: (d.author_name || []).map(person), year: num(d.first_publish_year),
        editionCount: d.editions?.numFound ?? 0,
        pages: num(d.number_of_pages_median), publisher: tidyPublisher(e.publisher?.[0]), isbns: (e.isbn || []).filter(i => i.length === 13).concat((e.isbn || []).filter(i => i.length === 10)),
        genres: d.subject || [], language: LANG[e.language?.[0]] || e.language?.[0] || null, edition: e.key?.replace("/books/", "") || null,
      };
    });
  },
  // two ways in: by Open Library work IDs (fast, exact), or by a title search (slower, the fallback)
  async wikidata(clue, get) {
    const olids = (clue.olids || []).filter(id => /^OL\d+[WM]$/.test(id)).slice(0, 10);
    if (!olids.length && !clue.title) return [];
    const t = shortTitle(clue.title).replace(/["\\]/g, " "), s = surname(clue.author).replace(/["\\]/g, "");
    const pick = olids.length
      ? `VALUES ?olid { ${olids.map(id => `"${id}"`).join(" ")} } ?work wdt:P648 ?olid.
  OPTIONAL { ?work wdt:P50 ?a. ?a rdfs:label ?an. FILTER(LANG(?an) = "en") }`
      : `SERVICE wikibase:mwapi { bd:serviceParam wikibase:endpoint "www.wikidata.org"; wikibase:api "Search"; mwapi:srsearch "${t} haswbstatement:P50"; mwapi:srlimit "10". ?work wikibase:apiOutputItem mwapi:title. }
  ?work wdt:P50 ?a. ?a rdfs:label ?an. FILTER(LANG(?an) = "en"${s ? ` && CONTAINS(LCASE(?an), "${s}")` : ""})
  OPTIONAL { ?work wdt:P648 ?olid. }`;
    const query = `SELECT ?work ?workLabel ?olid (SAMPLE(?an) AS ?author) (MIN(YEAR(?date)) AS ?year) ?series ?seriesLabel ?ord (GROUP_CONCAT(DISTINCT ?genreLabel; separator="|") AS ?genres) WHERE {
  ${pick}
  OPTIONAL { ?work wdt:P577 ?date. }
  OPTIONAL { ?work p:P179 ?st. ?st ps:P179 ?series. OPTIONAL { ?st pq:P1545 ?ord. } }
  OPTIONAL { ?work wdt:P136 ?genre. ?genre rdfs:label ?genreLabel. FILTER(LANG(?genreLabel) = "en") }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
} GROUP BY ?work ?workLabel ?olid ?series ?seriesLabel ?ord LIMIT 10`;
    const r = await get("wikidata", WD + "?" + new URLSearchParams({ query, format: "json" }).toString());
    const seen = new Set();
    return (r.results?.bindings || []).map(b => {
      const v = k => b[k]?.value ?? null;
      return {
        source: "wikidata", id: v("work")?.split("/").pop(), olid: v("olid"), title: v("workLabel"), author: v("author"), authors: [v("author")].filter(Boolean),
        year: num(v("year")), series: v("seriesLabel"), seriesId: v("series")?.split("/").pop() || null, seriesIndex: v("ord") && /^\d+(\.\d+)?$/.test(v("ord")) ? +v("ord") : null,
        genres: (v("genres") || "").split("|").filter(Boolean),
      };
    }).filter(c => (seen.has(c.id) ? false : seen.add(c.id)));
  },
  async google(clue, get, { key } = {}) {
    if (!key) return [];
    const q = clue.isbn ? `isbn:${clue.isbn}` : `intitle:${shortTitle(clue.title)}${clue.author ? ` inauthor:${surname(clue.author)}` : ""}`;
    const r = await get("google", GB + "?" + new URLSearchParams({ q, maxResults: 5, key, fields: "items(id,volumeInfo(title,authors,publishedDate,pageCount,categories,publisher,industryIdentifiers,language))" }).toString());
    return (r.items || []).map(i => {
      const v = i.volumeInfo || {}, ids = v.industryIdentifiers || [];
      return {
        source: "google", id: i.id, title: v.title, author: v.authors?.[0] || null, authors: v.authors || [],
        year: /^\d{4}/.test(v.publishedDate || "") ? +v.publishedDate.slice(0, 4) : null, pages: num(v.pageCount) || null,
        publisher: tidyPublisher(v.publisher), isbns: ids.filter(x => x.type === "ISBN_13").map(x => x.identifier).concat(ids.filter(x => x.type === "ISBN_10").map(x => x.identifier)),
        genres: (v.categories || []).flatMap(c => c.split(/\s*\/\s*/)), language: v.language || null,
      };
    });
  },
};

// ---- merging: which source a fact is taken from, first that has it wins ----
const ORDER = {
  title: ["openlibrary", "wikidata", "google", "stacks"], author: ["openlibrary", "wikidata", "google", "stacks"],
  year: ["wikidata", "openlibrary", "stacks"], series: ["wikidata", "stacks"], seriesIndex: ["wikidata", "stacks"],
  pages: ["openlibrary", "google", "stacks"], publisher: ["openlibrary", "google"], language: ["openlibrary", "google"],
};
function merge(picked) {
  const rec = { from: {}, ids: {} };
  for (const [f, order] of Object.entries(ORDER)) {
    for (const s of order) { const v = picked[s]?.[f]; if (v != null && v !== "") { rec[f] = v; rec.from[f] = s; break; } }
  }
  if (rec.series == null) delete rec.seriesIndex, delete rec.from.seriesIndex;
  else if (picked.wikidata?.seriesId && rec.from.series === "wikidata") { rec.seriesIds = { wikidata: picked.wikidata.seriesId }; rec.from.seriesIds = "wikidata"; }
  else if (picked.stacks?.seriesIds && rec.from.series === "stacks") { rec.seriesIds = picked.stacks.seriesIds; rec.from.seriesIds = "stacks"; }
  // the stacks' ISBN first: it's the same for everybody, so two readers who look up a book get the same ID (identity.js)
  const isbns = [...new Set(["stacks", "openlibrary", "google"].flatMap(s => picked[s]?.isbns || []))];
  if (isbns.length) { rec.isbns = isbns.slice(0, 6); rec.from.isbns = ["stacks", "openlibrary", "google"].find(s => picked[s]?.isbns?.length); }
  const genres = tidyGenres(["wikidata", "openlibrary", "google"].flatMap(s => picked[s]?.genres || []));
  if (genres.length) { rec.genres = genres; rec.from.genres = ["wikidata", "openlibrary", "google"].filter(s => picked[s]?.genres?.length).join("+"); }
  for (const s of Object.keys(picked)) if (picked[s]?.id) rec.ids[s] = picked[s].id;
  for (const [k, v] of Object.entries(picked.stacks?.ids || {})) rec.ids[k] ??= v;
  if (picked.openlibrary?.edition) rec.ids.edition = picked.openlibrary.edition;
  return rec;
}
const light = c => ({ title: c.title, author: c.author, year: c.year ?? null, pages: c.pages ?? null, ids: { [c.source]: c.id }, from: { title: c.source } });

// ---- caches: where finished lookups are kept, so each book is asked about once ----
export const memoryCache = () => { const m = new Map(); return { get: async k => m.get(k), set: async (k, v) => void m.set(k, v) }; };
export const browserCache = (prefix = "cat:") => ({
  get: async k => { try { return JSON.parse(localStorage.getItem(prefix + k)); } catch { return undefined; } },
  set: async (k, v) => { try { localStorage.setItem(prefix + k, JSON.stringify(v)); } catch { /* full: just don't keep it */ } },
});

// stacks: optional, the built-in list (js/stacks.js). It answers search() with no requests, and in find() it's the
// last word on each fact: what the live sources say wins, but if they can't be reached the stacks still answer.
export function createCatalogue({ fetch: get0 = (...a) => globalThis.fetch(...a), cache = memoryCache(), sources = ["openlibrary", "wikidata", "google"], googleKey = null, pace = PACE, stacks = null } = {}) {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const lanes = {};
  // one queue per source, so each is asked at its own pace however many finds are running
  const get = (src, url) => {
    const lane = lanes[src] ||= { last: 0, chain: Promise.resolve() };
    const run = lane.chain.then(async () => {
      const wait = lane.last + (pace[src] ?? 1000) - Date.now();
      if (wait > 0) await sleep(wait);
      lane.last = Date.now();
      const call = async () => {
        const ctl = typeof AbortController === "function" ? new AbortController() : null;
        const timer = ctl && setTimeout(() => ctl.abort(), TIMEOUT);
        try { return await get0(url, { headers: { Accept: "application/json" }, signal: ctl?.signal }); } finally { clearTimeout(timer); }
      };
      let r = await call();
      if (r.status === 429 || r.status === 503) {
        // "too many requests": wait as long as the source asks (at most a minute), pause its queue, try once more
        const s = Math.min(60, +(r.headers?.get?.("retry-after")) || 10);
        await sleep(s * 1000 * (pace[src] === 0 ? 0 : 1));
        lane.last = Date.now();
        r = await call();
      }
      if (!r.ok) throw Object.assign(new Error(`${src} said ${r.status}`), { status: r.status });
      return r.json();
    });
    lane.chain = run.catch(() => {});
    return run;
  };
  const ask = async (src, clue, opts) => {
    if (!sources.includes(src)) return { src, list: [] };
    try { return { src, list: await SOURCES[src](clue, get, opts) }; } catch (err) { return { src, list: [], missed: true, err }; }
  };

  async function find(clue) {
    if (clue.isbn) clue = { isbn: String(clue.isbn).replace(/[^0-9X]/gi, "").toUpperCase() };
    const key = "find:" + (clue.isbn ? "isbn:" + clue.isbn : bare(clue.title) + "|" + surname(clue.author));
    const hit = await cache.get(key);
    if (hit?.v === 2) return hit; // answers kept before 28 Dec 2026 may lack an ISBN
    const fits = c => clue.isbn ? true : sameTitle(c.title, clue.title) && (!clue.author || byAuthor(clue.author, c.authors));
    // Open Library first: its work ID lets Wikidata's answer be matched exactly rather than by title alone
    // Open Library often lists one book as several works (reprints filed separately): the real one has the most editions,
    // and Wikidata, which records each book's Open Library ID, settles it when it can.
    const ol = await ask("openlibrary", clue);
    const exact = c => (clue.title && bare(c.title) === bare(clue.title) ? 1 : 0); // "Dune" beats "Dune Messiah" for "Dune"
    const olSure = ol.list.filter(fits);
    const olFit = (olSure.length || !clue.title || !clue.author || clue.isbn ? olSure : ol.list.filter(c => exact(c) && maybeAuthor(clue.author, c.authors))).sort((a, b) => exact(b) - exact(a) || b.editionCount - a.editionCount);
    const first = olFit[0] || null;
    const wdClue = clue.title ? clue : first ? { title: first.title, author: first.author } : clue;
    const olIds = new Set(olFit.map(c => c.olid));
    const wdFits = list => list.filter(c => !/^Q\d+$/.test(c.title || "") && (olIds.has(c.olid) || (sameTitle(c.title, wdClue.title) && (!wdClue.author || byAuthor(wdClue.author, c.authors)))));
    // Wikidata by Open Library ID first; the title search only when no ID is linked there
    const [wdById, gb] = await Promise.all([olIds.size ? ask("wikidata", { olids: [...olIds] }) : { src: "wikidata", list: [] }, ask("google", clue, { key: googleKey })]);
    const wd = wdFits(wdById.list).length || wdById.missed ? wdById : await ask("wikidata", wdClue);
    const score = c => (bare(c.title) === bare(wdClue.title) ? 16 : 0) + (olIds.has(c.olid) ? 4 : 0) + (c.year ? 2 : 0) + (c.genres.length ? 1 : 0) + (c.series ? 1 : 0) - (/^Q\d+$/.test(c.title || "") ? 9 : 0);
    const wdFit = wdFits(wd.list);
    const wdBest = wdFit.sort((a, b) => score(b) - score(a))[0] || null;
    // Wikidata's link to Open Library is usually right but not always (its Dune points at Dune Messiah):
    // follow it only when it doesn't trade an exact title for a different one
    const linked = olFit.find(c => wdBest?.olid && c.olid === wdBest.olid);
    let base = linked && (exact(linked) || !first || !exact(first)) ? linked : first;
    if (wdBest?.olid && /W$/.test(wdBest.olid) && !olIds.has(wdBest.olid)) {
      // Wikidata names a work the title search didn't return (often the original, filed under its own title):
      // take it if it's the more established record, i.e. it has more editions than the best match so far
      const got = await ask("openlibrary", { q: `key:/works/${wdBest.olid}` }, { limit: 1 });
      const w = got.list[0];
      if (w && byAuthor(clue.author || first?.author, w.authors) && (!first || w.editionCount > first.editionCount)) base = w;
      else if (got.missed) ol.missed = true;
    }
    const gbBest = gb.list.filter(fits)[0] || null;
    // the edition Open Library puts first often has no ISBN though others of the same book do, so ask for all of them (copies of the
    // work included). One is enough, and always the same one, so two readers who look up a book get the same ID: English first, then the lowest
    const st = stacks && clue.title ? await stacks.find(clue).catch(() => null) : null;
    if (base && !base.isbns.length && !gbBest?.isbns.length && !st?.isbns) {
      const works = [base, ...olFit.filter(c => c !== base && bare(c.title) === bare(base.title))].map(c => c.olid).filter(id => /^OL\d+W$/.test(id)).slice(0, 5);
      try {
        const r = works.length ? await get("openlibrary", OL + "?" + new URLSearchParams({ q: `key:(${works.map(w => "/works/" + w).join(" OR ")})`, fields: "key,isbn", limit: 5 })) : {};
        const of = w => [...new Set(((r.docs || []).find(d => d.key === "/works/" + w)?.isbn || []).map(isbn13).filter(Boolean))].sort((a, b) => /^978[01]/.test(b) - /^978[01]/.test(a) || (a < b ? -1 : 1));
        const one = works.map(of).find(l => l.length)?.[0];
        if (one) base = { ...base, isbns: [one] };
      } catch { ol.missed = true; }
    }
    const picked = { openlibrary: base, wikidata: wdBest, google: gbBest, stacks: st };
    const missed = [ol, wd, gb].filter(x => x.missed).map(x => x.src);
    const any = base || wdBest || gbBest || st;
    const record = any ? merge(picked) : null;
    // keep the title in the form that was asked for: the canonical work may be filed under its original-language title
    if (record && clue.title && !sameTitle(record.title, clue.title)) {
      const t = [wdBest, gbBest, first].find(c => c && sameTitle(c.title, clue.title));
      if (t) { record.title = t.title; record.from.title = t.source; }
    }
    // and the author's name as it was asked for, not in another alphabet or spelling
    if (record && clue.author && !byAuthor(clue.author, [record.author])) record.author = clue.author, delete record.from.author;
    const out = {
      v: 2, record,
      // several Open Library works with the same title and author are copies of one book, not a choice to make
      sure: !!(clue.isbn ? base || gbBest : (base && wdBest) || (base && olFit.every(c => bare(c.title) === bare(base.title))) || (wdBest && gbBest) || (st && (base || wdBest))),
      alternatives: ol.list.filter(c => !fits(c)).slice(0, 5).map(light),
      missed,
    };
    if (!missed.length) await cache.set(key, out);
    return out;
  }

  async function search(text, { limit = 8 } = {}) {
    const q = String(text || "").trim();
    if (q.length < 2) return [];
    const key = "search:" + words(q);
    if (stacks) {
      const local = await stacks.search(q, { limit }).catch(() => []);
      if (local.length) return local; // the built-in list knows it: no need to ask anyone
    }
    const hit = await cache.get(key);
    if (hit) return hit;
    const ol = await ask("openlibrary", { q }, { limit });
    const out = ol.list.map(c => ({ ...merge({ openlibrary: c }) }));
    if (!ol.missed) await cache.set(key, out);
    return out;
  }

  return { find, search };
}
