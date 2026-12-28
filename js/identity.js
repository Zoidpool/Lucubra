// Identity: which books are the same book, whichever library they come from.
// A book's ID is its ISBN, written as 13 digits. An ISBN belongs to one edition, though (the paperback of Dune and its e-book have
// different ones), so an index links the editions of a book: they count once, under the first ISBN it met.
// Interface:
//   isbn13(text) -> "9780441013593" | null    an ISBN of either length, dashes or not; null when its check digit is wrong
//   isbnsOf(book) -> isbn13[]                 the book's valid ones, in its own order
//   bookId(book) -> isbn13 | null             the ID it goes by on its own; null = it has no ISBN yet (js/gaps.js finds them)
//   titleKey(book) -> text                    its title without the subtitle, and the author's surname ("" when there's nothing to go on)
//   createIndex(books) -> { add(book), find(book), groups() }
//     find -> { id, isbns, works, members } | null: the book this one is. In order: a shared ISBN; the same work at Open Library
//       (book.ids.openlibrary); the same title and author, unless they're different volumes. id is null until one of them has an ISBN.
//     add -> the same, with this book counted in. A book that turns out to join two groups makes them one, and the older ID stays.

export function isbn13(v) {
  const s = String(v ?? "").toUpperCase().replace(/[^0-9X]/g, "");
  const check = d => String((10 - [...d].reduce((n, c, i) => n + c * (i % 2 ? 3 : 1), 0) % 10) % 10);
  if (/^97[89]\d{10}$/.test(s)) return check(s.slice(0, 12)) === s[12] ? s : null;
  if (!/^\d{9}[\dX]$/.test(s)) return null;
  if ([...s].reduce((n, c, i) => n + (c === "X" ? 10 : +c) * (10 - i), 0) % 11) return null;
  const d = "978" + s.slice(0, 9);
  return d + check(d);
}
export const isbnsOf = b => [...new Set((b.isbns || []).map(isbn13).filter(Boolean))];
export const bookId = b => isbnsOf(b)[0] || null;

const plain = s => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim(); // any alphabet
export function titleKey(b) {
  const t = plain(String(b.title ?? "").split(/[:(]/)[0]) || plain(b.title), a = plain(b.author).split(" ").pop();
  return t && a ? `${t}|${a}` : "";
}
// two volumes under one title: another place in the series, or another "Vol. 2" in the title
const volume = b => plain(b.title).match(/\b(?:vol|volume|book|part|no) (\d+)\b/)?.[1] ?? null, place = b => { const n = parseFloat(b.seriesIndex); return Number.isFinite(n) ? n : null; };
const differ = (x, y) => x !== null && y !== null && x !== y;
const apart = (a, b) => differ(volume(a), volume(b)) || differ(place(a), place(b));

export function createIndex(books = []) {
  const all = new Set(), byIsbn = new Map(), byWork = new Map(), byKey = new Map();
  const work = b => b.ids?.openlibrary || null;
  const hits = b => [...new Set([
    ...isbnsOf(b).map(i => byIsbn.get(i)), byWork.get(work(b)),
    ...(byKey.get(titleKey(b)) || []).filter(g => !g.members.some(m => apart(m, b))),
  ].filter(Boolean))];
  const find = b => hits(b)[0] || null;
  let n = 0;
  function add(b) {
    const found = hits(b).sort((x, y) => x.n - y.n), g = found[0] || { n: n++, isbns: [], works: [], keys: new Set(), members: [], get id() { return this.isbns[0] || null; } };
    all.add(g);
    const take = (isbns, works, keys, members) => {
      for (const i of isbns) { if (!g.isbns.includes(i)) g.isbns.push(i); byIsbn.set(i, g); }
      for (const w of works) { if (!g.works.includes(w)) g.works.push(w); byWork.set(w, g); }
      for (const k of keys) { g.keys.add(k); byKey.set(k, [...new Set([...(byKey.get(k) || []), g])]); }
      g.members.push(...members);
    };
    for (const o of found.slice(1)) {
      all.delete(o);
      for (const k of o.keys) byKey.set(k, byKey.get(k).filter(x => x !== o));
      take(o.isbns, o.works, o.keys, o.members);
    }
    take(isbnsOf(b), [work(b)].filter(Boolean), [titleKey(b)].filter(Boolean), [b]);
    return g;
  }
  books.forEach(add);
  return { add, find, groups: () => [...all] };
}
