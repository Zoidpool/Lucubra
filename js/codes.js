// Codes: what a book's colour and spine marks mean.
// Interface: createCodes({ yearOf, pagesOf }) -> {
//   MODES                      { shelf, status, stars, era, owned, length } -> { label, phrase }
//   modeOf(cb) -> mode         the colour mode an address asks for (state.cb), "shelf" when it names none or an unknown one
//   Every colour answer takes the mode; this module keeps no setting of its own (unknown modes read as "shelf"):
//   colour(book, mode) -> { l, c, h, css, ink }   the binding colour
//   paint(book, mode) -> "--c:…;--ct:…;--cap:…"   inline style for any element that shows a book
//   rank(book, mode) -> number colour order, for the "in colour order" sort
//   legend(books, mode) -> [{ key, label, colour, ink, n, ids, filter }]   the key for these books
//   marks(book) -> html        the small things printed on a spine (status, stars, series, favourite)
//   markClasses(book) -> [class]   which of those marks a spine has to leave room for (k-no, k-stars, k-fav), for the book's element
//   MARKS -> [{ key, label, test, own }]   what each spine mark means, for the key (own: it's about the copies you own)
//   ownClass(book) -> "m-print" | "m-print m-both" | "m-digital" | ""   how a book shows the copies you own, whatever the colour mode:
//                    a paper foot (print), a foot half paper, half glass (print and digital), a dark glass binding (only digital)
//   era(book) -> "old" | "classic" | "modern" | ""   the binding style
// }
// Colours are OKLCH so each set of keys is evenly spaced in hue or lightness; a light colour gets dark lettering.

import { ERAS, LENS, eraKey, lenKey } from "./query.js?v=0f378cb74b";
import { ownKind } from "./library.js?v=0f378cb74b";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hash = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const C = (l, c, h) => ({ l, c, h, css: `oklch(${l} ${c} ${h})`, ink: l >= 0.6 });

// One colour per shelf, picked so neighbours in hue are far apart in lightness.
const SHELF = {
  "Modern Classics": C(0.5, 0.09, 185), "Science Fiction": C(0.47, 0.13, 255), "Detective & Mystery": C(0.38, 0.06, 285),
  "Epic Fantasy": C(0.44, 0.15, 25), "World Literature": C(0.56, 0.12, 128), "Football & Sport": C(0.44, 0.12, 150),
  "Psychology": C(0.66, 0.1, 225), "Adventure & Historical Fiction": C(0.57, 0.13, 58), "Romanian Literature": C(0.4, 0.13, 268),
  "European Classics": C(0.63, 0.11, 85), "Philosophy & Strategy": C(0.43, 0.13, 310), "Business & Ideas": C(0.58, 0.035, 70),
  "Childhood Classics": C(0.7, 0.13, 150), "Black Library": C(0.27, 0.025, 150), "Comics & Graphic Novels": C(0.64, 0.16, 18),
  "Russian Classics": C(0.5, 0.17, 38), "Epic Poetry & Antiquity": C(0.74, 0.12, 95), "Gothic & Horror Classics": C(0.3, 0.07, 350),
  // the starter lists' shelves (starters.js)
  Classics: C(0.54, 0.09, 70), "Contemporary Fiction": C(0.6, 0.1, 205), Romance: C(0.6, 0.14, 0), Horror: C(0.31, 0.11, 20),
  "Science & Ideas": C(0.52, 0.1, 170), "History & Biography": C(0.46, 0.08, 45),
  Other: C(0.5, 0.02, 60),
};
const GREY = C(0.36, 0.01, 60);

export function createCodes({ yearOf, pagesOf }) {
  const eraOf = b => { const y = yearOf(b); return y == null ? "" : y < 1800 ? "old" : y < 1945 ? "classic" : "modern"; };

  const MODES = {
    shelf: {
      label: "Shelf", phrase: "coloured by shelf",
      key: b => b.category || "Other",
      keys: bs => [...new Set(bs.map(b => b.category || "Other"))].sort((a, b) => Object.keys(SHELF).indexOf(a) - Object.keys(SHELF).indexOf(b)).map(k => [k, k]),
      colour: k => SHELF[k] || SHELF.Other, filter: k => ({ c: k }),
    },
    status: {
      label: "Status", phrase: "coloured by status",
      key: b => b.status,
      keys: () => [["read", "Read"], ["reading", "Reading now"], ["to-read", "Up next"], ["recommended", "Wishlist"], ["dropped", "Dropped"], ["dismissed", "Not for me"]],
      colour: k => ({ read: C(0.5, 0.11, 150), reading: C(0.52, 0.18, 27), "to-read": C(0.72, 0.14, 78), recommended: C(0.48, 0.07, 245), dropped: C(0.45, 0.1, 325), dismissed: GREY }[k]),
      filter: k => ({ s: k }),
    },
    stars: {
      label: "Stars", phrase: "coloured by my stars",
      key: b => String(Math.floor(b.rating || 0)),
      keys: () => [["5", "Five stars"], ["4", "4 to 4.75"], ["3", "3 to 3.75"], ["2", "2 to 2.75"], ["1", "Under 2"], ["0", "No stars yet"]],
      colour: k => [GREY, C(0.34, 0.06, 30), C(0.42, 0.08, 40), C(0.5, 0.1, 52), C(0.6, 0.12, 66), C(0.76, 0.14, 88)][+k],
      filter: k => (k === "5" ? { st: "5" } : k === "4" ? { st: "4" } : k === "0" ? { st: "0" } : null),
    },
    era: {
      label: "Era", phrase: "coloured by when they were written",
      key: b => eraKey(yearOf(b)),
      keys: () => [...ERAS.map(e => [e.k, e.label]), ["", "Undated"]],
      colour: k => ({ old: C(0.42, 0.08, 55), c19: C(0.42, 0.13, 15), early: C(0.44, 0.1, 305), post: C(0.5, 0.11, 240), now: C(0.68, 0.12, 175) }[k] || GREY),
      filter: k => (k ? { era: k } : null),
    },
    owned: {
      label: "Owned copy", phrase: "coloured by how I own them",
      key: ownKind,
      keys: () => [["print", "Print"], ["both", "Print and digital"], ["ebook", "E-book"], ["audio", "Audiobook"], ["", "Not marked"]],
      colour: k => ({ print: C(0.44, 0.1, 45), both: C(0.66, 0.13, 85), ebook: C(0.56, 0.12, 225), audio: C(0.5, 0.14, 310) }[k] || GREY),
      // each colour's own books and no others: "In print" in the filter also takes in books you have both ways
      filter: k => ({ own: { print: "print-only", both: "both", ebook: "ebook-only", audio: "audio-only" }[k] || "none" }),
    },
    length: {
      label: "Length", phrase: "coloured by length",
      key: b => lenKey(pagesOf(b)),
      keys: () => [...LENS.map(e => [e.k, e.label]), ["", "Unknown"]],
      colour: k => ({ short: C(0.74, 0.11, 135), mid: C(0.54, 0.11, 165), long: C(0.34, 0.08, 200) }[k] || GREY),
      filter: k => (k ? { len: k } : null),
    },
  };

  const api = {
    MODES, era: eraOf,
    ownClass: b => ({ print: "m-print", both: "m-print m-both", ebook: "m-digital", audio: "m-digital" }[ownKind(b)] || ""),
    modeOf: cb => (MODES[cb] ? cb : "shelf"),
    colour(b, mode) {
      const M = MODES[mode] || MODES.shelf, base = M.colour(M.key(b)) || GREY;
      // books in one series share a binding exactly; other books shift lightness a touch so a run of spines still reads as separate books
      const d = b.series ? 0 : ((hash(b.id) % 5) - 2) * 0.018;
      return { ...base, css: `oklch(${(base.l + d).toFixed(3)} ${base.c} ${base.h})` };
    },
    paint(b, mode) {
      const c = api.colour(b, mode), cap = SHELF[b.category] || SHELF.Other;
      return `--c:${c.css};--ct:${c.ink ? "#2a1f15" : "#ecd393"};--ts:${c.ink ? "none" : "0 1px 0 rgba(0,0,0,.6)"};--cap:${cap.css}`;
    },
    rank(b, mode) {
      const m = api.modeOf(mode), M = MODES[m], keys = M.keys([b]).map(k => k[0]);
      const all = m === "shelf" ? Object.keys(SHELF) : keys, i = all.indexOf(M.key(b));
      return (i < 0 ? 99 : i) * 10 + (1 - api.colour(b, m).l);
    },
    legend(books, mode) {
      const M = MODES[mode] || MODES.shelf, by = new Map();
      for (const b of books) { const k = M.key(b); if (!by.has(k)) by.set(k, []); by.get(k).push(b.id); }
      return M.keys(books).filter(([k]) => by.has(k)).map(([key, label]) => {
        const c = M.colour(key) || GREY;
        return { key, label, colour: c.css, ink: c.ink, n: by.get(key).length, ids: by.get(key), filter: M.filter(key) };
      });
    },
    MARKS: [
      { key: "read", label: "Gilt bands: read", test: b => b.status === "read" },
      { key: "reading", label: "Red ribbon: reading now", test: b => b.status === "reading" },
      { key: "next", label: "Paper band: up next", test: b => b.status === "to-read" },
      { key: "wish", label: "Dotted edge: wishlist", test: b => b.status === "recommended" },
      { key: "dropped", label: "Torn band: dropped", test: b => b.status === "dropped" },
      { key: "stars", label: "Dots at the foot: my stars", test: b => b.rating > 0 },
      { key: "series", label: "Number: place in a series", test: b => !!b.series },
      { key: "fav", label: "Star at the head: favourite", test: b => !!b.favorite },
      { key: "old", label: "Raised ribs: written before 1800", test: b => eraOf(b) === "old" },
      { key: "classic", label: "Dark label: 1800 to 1944", test: b => eraOf(b) === "classic" },
      { key: "print", label: "In print", own: true, test: b => ownKind(b) === "print" },
      { key: "both", label: "Print and digital", own: true, test: b => ownKind(b) === "both" },
      { key: "digital", label: "Only digital", own: true, test: b => ["ebook", "audio"].includes(ownKind(b)) },
    ],
    markClasses: b => [b.series && parseFloat(b.seriesIndex) && "k-no", b.rating && "k-stars", b.favorite && "k-fav"].filter(Boolean),
    marks(b) {
      const n = parseFloat(b.seriesIndex);
      return [
        b.favorite ? `<i class="m-fav" aria-hidden="true">✦</i>` : "",
        b.series && n ? `<i class="m-no" aria-hidden="true">${esc(String(b.seriesIndex).replace(/\.0$/, ""))}</i>` : "",
        b.status === "to-read" ? `<i class="m-band" aria-hidden="true"></i>` : b.status === "dropped" ? `<i class="m-band m-torn" aria-hidden="true"></i>` : "",
        b.status === "reading" ? `<i class="m-prog" aria-hidden="true" style="--p:${b.pages ? Math.min(100, Math.round(100 * (b.currentPage || 0) / b.pages)) : 0}%"></i>` : "",
        b.rating ? `<i class="m-stars" aria-hidden="true" style="--n:${Math.round(b.rating)}"></i>` : "",
      ].join("");
    },
  };
  return api;
}
