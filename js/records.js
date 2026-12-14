// Records: how a book is stored. A book on screen is one object; on disk it is two halves:
//   - a catalogue record: facts about the book that are the same for every reader (title, author, first year,
//     pages, series, publisher, ISBNs, genres, the great-books lists it is on), and where each fact came from;
//   - a library entry: your copy of it (status, stars, notes, dates, your shelf), which points at its record by `ref`.
// A fact you corrected yourself is kept on your entry (entry.mine), so it wins over the record and survives
// the record being refreshed. On a website, many readers' entries point at one shared record.
// Interface:
//   FACTS                            the fact fields
//   join(entries, records) -> books  what the app works with: record facts, then your corrections, then your copy
//   split(books, previous = []) -> { entries, records }   the inverse: join(split(books)) gives the same books back.
//     Pass the previous records so a fact you corrected doesn't wipe the record's own value (it stays underneath).
//   from(book, field) -> "import" | "you" | "openlibrary" | "wikidata" | "google" | undefined   where a fact came from
// A book carries its sources in book.from ({ field: source }); a fact marked "you" is your correction.
// Series are records of their own ({ key: "series:…", kind: "series", name, ids }), so one series has one name and
// one set of IDs however many books are in it. A book record points at its series with partOf: [{ ref, index }]
// (a list: a book can sit in two series). Nesting is kept on the book only; a series' books are found by asking
// which books point at it. On screen a book still has plain `series` and `seriesIndex` (its first series),
// plus `seriesRef`, and `seriesIds` when a source gave the series' own IDs.

export const FACTS = ["title", "author", "series", "seriesIndex", "seriesIds", "year", "pages", "lists", "publisher", "isbns", "genres", "language", "ids"];
const isFact = k => FACTS.includes(k);
const SHOWN_ONLY = new Set(["ref", "from", "seriesRef", "seriesIds"]); // worked out by join, never stored on an entry

// a series is matched by a source ID first, then by its name with "the"/"a" and punctuation ignored
const nameKey = n => String(n ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim().replace(/^(the|a|an) /, "");
const slug = n => "series:" + (nameKey(n).replace(/ /g, "-").slice(0, 60) || "untitled");
export const isSeries = r => r?.kind === "series";

export const from = (b, f) => b.from?.[f];

export function join(entries, records) {
  const byKey = new Map(records.map(r => [r.key, r]));
  return entries.map(e => {
    const r = byKey.get(e.ref) || {};
    const { mine = {}, ref, ...copy } = e;
    const book = { ref };
    for (const f of FACTS) if (r[f] !== undefined) book[f] = r[f];
    const part = r.partOf?.[0], ser = part && byKey.get(part.ref);
    if (ser) {
      book.series = ser.name; book.seriesRef = ser.key;
      if (part.index != null) book.seriesIndex = part.index;
      if (ser.ids && Object.keys(ser.ids).length) book.seriesIds = ser.ids;
    }
    if (book.series === undefined) book.series = null;          // the page expects the field, empty or not
    if (book.seriesIndex === undefined) book.seriesIndex = null;
    Object.assign(book, mine, copy);
    const src = { ...(r.from || {}) };
    for (const f of Object.keys(mine)) src[f] = "you";
    if (Object.keys(src).length) book.from = src;
    return book;
  });
}

export function split(books, previous = []) {
  const prev = new Map(previous.map(r => [r.key, r]));
  const records = new Map(), entries = [];
  // every series known so far, findable by key, by source ID and by name
  const series = new Map(previous.filter(isSeries).map(r => [r.key, structuredClone(r)]));
  const byName = new Map(), byId = new Map();
  const index = sr => { byName.set(nameKey(sr.name), sr); for (const [src, id] of Object.entries(sr.ids || {})) byId.set(src + ":" + id, sr); };
  series.forEach(index);
  const seriesFor = (name, ids, ref) => {
    let sr = (ref && series.get(ref) && nameKey(series.get(ref).name) === nameKey(name) ? series.get(ref) : null)
      || Object.entries(ids || {}).map(([src, id]) => byId.get(src + ":" + id)).find(Boolean)
      || byName.get(nameKey(name));
    if (!sr) {
      let key = slug(name); for (let i = 2; series.has(key); i++) key = slug(name) + "-" + i;
      sr = { key, kind: "series", name };
      series.set(key, sr);
    }
    if (ids) sr.ids = { ...(sr.ids || {}), ...ids };
    index(sr);
    return sr;
  };
  for (const b of books) {
    const key = b.ref || "local:" + b.id;
    const r = records.get(key) || structuredClone(prev.get(key) || { key });
    const e = { ref: key }, mine = {}, src = {};
    for (const [k, v] of Object.entries(b)) {
      if (SHOWN_ONLY.has(k)) continue;
      if (!isFact(k)) { e[k] = v; continue; }
      if (from(b, k) === "you") mine[k] = v;
      else if (k === "series" || k === "seriesIndex") { if (from(b, k)) src[k] = from(b, k); }
      else { r[k] = v; if (from(b, k)) src[k] = from(b, k); }
    }
    // the record's series: the book's own unless you've corrected it (then the record keeps what it had)
    if (from(b, "series") !== "you") {
      const rest = (r.partOf || []).slice(1);
      if (b.series) {
        const sr = seriesFor(b.series, b.seriesIds, b.seriesRef);
        r.partOf = [{ ref: sr.key, ...(b.seriesIndex != null ? { index: b.seriesIndex } : {}) }, ...rest.filter(p => p.ref !== sr.key)];
      } else if (rest.length) r.partOf = rest; else delete r.partOf;
    }
    delete r.series; delete r.seriesIndex;
    // a fact the book no longer has (taken back by Undo, say) leaves the record too; the previous value
    // only stays underneath a fact you've edited yourself
    for (const f of FACTS) if (!(f in b) && from(b, f) !== "you" && f in r) { delete r[f]; if (r.from) delete r.from[f]; }
    if (!b.series && from(b, "series") !== "you" && r.from) { delete r.from.series; delete r.from.seriesIndex; }
    const keep = Object.fromEntries(Object.entries(r.from || {}).filter(([f]) => from(b, f) === "you"));
    if (Object.keys(src).length || Object.keys(keep).length) r.from = { ...keep, ...src }; else delete r.from;
    if (Object.keys(mine).length) e.mine = mine;
    records.set(key, r);
    entries.push(e);
  }
  // keep only series some book still points at
  const used = new Set([...records.values()].flatMap(r => (r.partOf || []).map(p => p.ref)));
  for (const k of series.keys()) if (!used.has(k)) series.delete(k);
  return { entries, records: [...records.values(), ...series.values()] };
}
