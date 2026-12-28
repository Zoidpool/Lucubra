// Import reader: reads a library export from any site into books the library can take (library.act("import")).
// Interface: readExport(text) -> { site, books, problems }
//   site: "Goodreads" | "StoryGraph" | "LibraryThing" | "Libib" | "a spreadsheet" (any file with a title and an author column)
//   books: plain books (title, author, status, rating, finishedDate, startedDate, reads (earlier reads, library.js), series, seriesIndex, isbns, pages, year,
//          publisher, category, thoughts, note, goodreadsId, from), ready for library.act("import", null, { books }).
//   problems: [{ row, why }] rows (the header is row 1) that couldn't be read (no title or author), so the page can say so.
// Also: dateOf(text) -> "yyyy-mm-dd" | "yyyy-mm" | "yyyy" | null   a date as the sites write it, made tidy
//       parseCSV(text) -> rows                                    RFC 4180: quotes, commas and line breaks in fields
//
// One reader for every site. The site is recognised by its column names, never by the file name; comma- and
// tab-separated files both work. Columns are found by their usual names (first one with a value wins), so a site
// moving a column doesn't matter. A site's PROFILE adds only what is its own habit:
//   Goodreads     Exclusive Shelf (read, currently-reading, to-read; any other shelf of yours = up next, dnf and the like =
//                 dropped); Date Read fills a missing day with the 1st (see goodreadsDate); Book Id kept
//   StoryGraph    Read Status (read, currently-reading, to-read, did-not-finish), Star Rating in quarters, Last Date Read
//   LibraryThing  Primary Author as "Le Guin, Ursula K.", Rating in halves, Collections ("Currently reading", "To read"...)
//   Libib         creators, ean_isbn13 / upc_isbn10, status (Completed, In progress, Not begun, Abandoned), completed
// The same for every site:
//   a title ending in "(The Expanse, #1)" gives the series and its number;  the first tag or shelf that isn't a status,
//   "owned", "favourites" and the like becomes the book's shelf ("science-fiction" -> "Science Fiction");  every ISBN in
//   any ISBN-like column, 13 digits first;  stars out of 5 (quarters kept) or 10;  reviews and notes without markup.
// Every fact is marked as coming from the import, so the catalogue may refine it later and Fill in the gaps knows.

// RFC 4180 CSV: quoted fields may hold commas, line breaks and doubled quotes
export function parseCSV(text) {
  const rows = []; let row = [], f = "", q = false;
  const s = String(text).replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(f); f = ""; rows.push(row); row = [];
    } else f += c;
  }
  if (f !== "" || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim() !== ""));
}

const say = v => String(v ?? "").trim();
const RANGE = /\s*[-–]\s*(?=\d{4}|\d{1,2}[/.]\d{1,2}[/.]\d{4})/; // "2023/01/05-2023/01/12"

// "2026/10/12", "2026-10-12", "2026-10", "2026", "12/10/2026" (day first, as in most of the world, unless the first part is over 12)
export function dateOf(v) {
  const s = say(v).split(/\s*[-–]\s*(?=\d{4})|,\s*/).pop(); // StoryGraph's "Dates Read" may hold a range: the last date counts
  let m = s.match(/^(\d{4})(?:[/.-](\d{1,2})(?:[/.-](\d{1,2}))?)?/);
  if (m) return [m[1], m[2] && m[2].padStart(2, "0"), m[3] && m[3].padStart(2, "0")].filter(Boolean).join("-");
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (m) { const [a, b] = [+m[1], +m[2]], [d, mo] = b > 12 ? [b, a] : [a, b]; return `${m[3]}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`; }
  return null;
}
// Goodreads fills a missing day with the 1st (and a missing month with January), so a 1st is read as "that month" and
// 1 January as "that year": a finish date may be partial, and a real finish on the 1st only loses its day.
const goodreadsDate = v => { const d = dateOf(v); return d && d.replace(/^(\d{4}-\d{2})-01$/, "$1").replace(/^(\d{4})-01$/, "$1"); };

const DROPPED = /did.?not.?finish|\bdnf\b|abandon|gave.?up|\bdropped\b|unfinished/i, NOT_FOR_ME = /set aside|not.?for.?me/i; // started and given up; turned down unread
const given = v => (DROPPED.test(v) ? "dropped" : NOT_FOR_ME.test(v) ? "dismissed" : null);
// what a status word means
function statusOf(v, hasDate) {
  const s = say(v).toLowerCase();
  if (/currently|in progress|reading now|^reading$/.test(s)) return "reading";
  if (given(s)) return given(s);
  if (/to.?read|want|wish|not begun|tbr|up next|plan/.test(s)) return "to-read";
  if (/\bread\b|finished|completed|done/.test(s)) return "read";
  return hasDate ? "read" : "to-read";
}

const PROFILES = [
  { site: "Goodreads", test: h => h.has("exclusive shelf") || h.has("author l-f"), date: goodreadsDate,
    // the exclusive shelf is the status; one of your own exclusive shelves means up next, unless it says you gave it up
    status: v => ({ read: "read", "currently-reading": "reading", "to-read": "to-read" }[say(v).toLowerCase()] || given(v) || "to-read"),
    extra: col => (col("book id") ? { goodreadsId: col("book id") } : {}) },
  { site: "StoryGraph", test: h => h.has("read status") && h.has("star rating") },
  { site: "LibraryThing", test: h => h.has("primary author") || (h.has("collections") && h.has("date read")), lastFirst: true },
  { site: "Libib", test: h => h.has("ean_isbn13") || (h.has("creators") && h.has("item_type")) },
];
const SPREADSHEET = { site: "a spreadsheet" };

// StoryGraph's "Dates Read": every read it has dates for, "2019/05/01-2019/06/02, 2024/03/01-2024/03/20", oldest first
const readsIn = v => say(v).split(/\s*[,;]\s*/).filter(Boolean).map(p => { const [a, z] = p.split(RANGE); return z ? { started: dateOf(a), finished: dateOf(z) } : { finished: dateOf(a) }; })
  .filter(r => r.finished).map(r => (r.started ? r : { finished: r.finished })).sort((a, b) => a.finished.localeCompare(b.finished));

// the usual names for each fact, in order: the first of them that has a value in a row wins
const COLS = {
  title: ["title", "book title", "name"],
  author: ["author", "authors", "primary author", "creators", "creator", "writer", "author(s)"],
  status: ["exclusive shelf", "read status", "status", "shelf", "reading status", "collections"],
  rating: ["star rating", "my rating", "rating", "stars", "score"],
  finished: ["last date read", "date read", "date finished", "finished", "completed", "date completed", "read date", "end date"],
  started: ["date started", "started", "began", "start date"],
  tags: ["tags", "bookshelves", "shelves", "genre", "genres", "group", "category"],
  review: ["my review", "review", "comment", "thoughts"],
  note: ["private notes", "private comment", "notes", "note"],
  pages: ["number of pages", "page count", "pages", "length", "num pages"],
  year: ["original publication year", "year published", "publication year", "publish_date", "date", "year", "published"],
  publisher: ["publisher", "publication"],
  owned: ["owned?", "owned", "owned copies", "own", "in collection"],
  format: ["format", "binding", "media", "edition format", "book format"],
};
// the copy you own: Goodreads gives Owned Copies and the edition's Binding, StoryGraph Owned? and Format, LibraryThing Media
// (everything in it is yours). No owned column and no LibraryThing media: nothing is said about owning.
const formatOf = v => /audio|audible|mp3|cd\b/i.test(v) ? "audio" : /kindle|e-?book|digital|epub|nook|kobo|pdf/i.test(v) ? "ebook" : v ? "print" : null;
function copiesOf(owned, format, ownsAll) {
  const yes = /^(yes|y|true|1|owned|x)$/i.test(owned) || parseInt(owned, 10) > 0;
  if (!yes && !(ownsAll && format)) return null;
  return [formatOf(format) || "print"];
}
const ISBN = /(?:97[89])?\d{9}[\dX]/gi;
const stars = v => { const n = parseFloat(say(v)); return Number.isFinite(n) && n > 0 && n <= 5 ? Math.round(n * 4) / 4 : n > 5 && n <= 10 ? Math.round(n * 2) / 4 : null; };
const num = v => { const n = parseInt(say(v), 10); return Number.isFinite(n) && n > 0 ? n : null; };
const prose = v => { const t = say(v).replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim(); return t || null; };
const shelfName = s => s.trim().replace(/[-_]+/g, " ").replace(/\s+/g, " ").replace(/\b\p{L}/gu, c => c.toUpperCase())
  .replace(/\b(And|Of|The|In|On|For|A)\b/g, (w, _, i) => (i ? w.toLowerCase() : w)).replace(/\bSci Fi\b/i, "Science Fiction");
// a tag that says nothing about the book's subject
const NOT_A_SHELF = /^(read|to-?read|currently-?reading|owned|favou?rites?|wishlist|your library|kindle|audiobooks?|e-?books?|library)$/i;
// "Le Guin, Ursula K." -> "Ursula K. Le Guin" (one comma only: "Smith, John, and Jane Doe" is left alone)
const nameOf = (a, lastFirst) => { const t = say(a).split(/\s*[;|]\s*/)[0]; const m = t.match(/^([^,]+),\s*([^,]+)$/); return m && (lastFirst || !/\b(jr|sr|ii|iii)\.?$/i.test(m[2])) ? `${m[2]} ${m[1]}` : t; };
// the series bracket at the end of a title: "(The Expanse, #1)", "(Discworld #3)", "(Dune, #1-3)", "(Discworld #8; City Watch #1)" (the first series is kept)
const TAIL = /\s*\(([^()]*#\s*[\d.][^()]*)\)\s*$/, ONE = /^(.*?),?\s*#\s*([\d.]+)(?:\s*[-–/]\s*[\d.]+)?$/; // also "#1/3" (book 1 of 3)
function seriesOf(title) {
  const tail = title.match(TAIL), one = tail && tail[1].split(";")[0].trim().match(ONE);
  return one && one[1].trim() ? { title: title.slice(0, tail.index).trim(), series: one[1].trim(), seriesIndex: one[2] } : { title };
}

function rowsOf(text) {
  const s = String(text).replace(/^﻿/, ""), first = s.split(/\r?\n/, 1)[0];
  const tab = (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length;
  return tab ? s.split(/\r?\n/).filter(l => l.trim()).map(l => l.split("\t")) : parseCSV(s);
}

export function readExport(text) {
  const [head = [], ...body] = rowsOf(text), names = head.map(h => h.trim().toLowerCase()), has = new Set(names);
  const P = PROFILES.find(p => p.test(has)) || SPREADSHEET, site = P.site;
  const at = Object.fromEntries(Object.entries(COLS).map(([k, list]) => [k, list.map(n => names.indexOf(n)).filter(i => i >= 0)]));
  if (!at.title.length || !at.author.length) return { site, books: [], problems: [{ row: 1, why: "This file has no Title or Author column, so it can't be read as a library. Goodreads, StoryGraph, LibraryThing and Libib exports all work, as does any spreadsheet with those two columns." }] };
  const date = P.date || dateOf;
  const books = [], problems = [];
  body.forEach((r, i) => {
    const get = k => { for (const j of at[k]) { const v = say(r[j]); if (v) return v; } return ""; };
    const col = name => { const j = names.indexOf(name); return j < 0 ? "" : say(r[j]); };
    const { title, series, seriesIndex } = seriesOf(get("title")), author = nameOf(get("author"), P.lastFirst).replace(/\s+/g, " ");
    if (!title || !author) return problems.push({ row: i + 2, why: "no title or author" });
    const listed = readsIn(col("dates read")), finished = date(get("finished")) || listed.at(-1)?.finished || null, statusWord = get("status");
    const status = P.status ? P.status(statusWord) : statusOf(statusWord, !!finished);
    const tag = get("tags").split(/[,;]/).map(s => s.trim())
      .find(s => s && !NOT_A_SHELF.test(s) && !given(s) && s.toLowerCase() !== statusWord.toLowerCase());
    const isbnText = names.map((n, k) => (/isbn|ean|upc/.test(n) ? say(r[k]) : "")).join(" ").replace(/[-="]/g, "");
    const isbns = [...new Set(isbnText.match(ISBN) || [])].sort((a, b) => b.length - a.length);
    // a year on its own may be short ("64", "-500"); inside a date it has 3 or 4 digits ("12/10/1969", "1969-10")
    const y = get("year"), year = parseInt(/^-?\d{1,4}$/.test(y) ? y : (y.match(/-?\b\d{3,4}\b/) || [])[0], 10), pages = num(get("pages"));
    const started = date(get("started")), review = prose(get("review")), note = prose(get("note"));
    const b = {
      title, author, status, rating: stars(get("rating")), category: tag ? shelfName(tag) : "Other",
      ...(series ? { series, seriesIndex } : {}),
      ...(isbns.length ? { isbns } : {}), ...(pages ? { pages } : {}), ...(Number.isFinite(year) && year !== 0 ? { year } : {}),
      ...(get("publisher") ? { publisher: get("publisher") } : {}),
      ...(status === "read" && finished ? { finishedDate: finished } : {}),
      ...(status === "dropped" ? { ...(finished ? { dropped: { date: finished } } : {}), ...(started ? { startedDate: started } : {}) } : {}),
      ...(status === "reading" ? { currentPage: 0, ...(started ? { startedDate: started } : {}) } : {}),
      ...(review ? { thoughts: review } : {}), ...(note ? { note } : {}),
      ...(P.extra ? P.extra(col) : {}),
    };
    // reads before the latest; on a book you're reading, or mean to read, again they are all earlier ones
    const last = listed.findLast(r => r.finished === finished) || (finished ? { finished } : null), before = listed.filter(r => r !== last);
    if (status === "read") {
      if (last?.started) b.startedDate = last.started;
      const more = Math.min(parseInt(col("read count"), 10) || 0, 100) - before.length - 1; // read more often than the file has dates for
      if (before.length || more > 0) b.reads = [...Array.from({ length: Math.max(0, more) }, () => ({})), ...before];
    } else if ((status === "reading" || status === "to-read") && last) b.reads = [...before, last];
    const copies = copiesOf(get("owned"), get("format"), P.site === "LibraryThing");
    if (copies) b.copies = copies;
    b.from = Object.fromEntries(["title", "author", "series", "seriesIndex", "isbns", "pages", "year", "publisher"].filter(k => b[k] != null).map(k => [k, "import"]));
    books.push(b);
  });
  return { site, books, problems };
}
