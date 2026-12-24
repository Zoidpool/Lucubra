// Room layout: where things go in the three rooms drawn by roomviews.js. Pure: numbers and words in, numbers and words out.
// Interface:
//   splitTitle(title, series) -> { lead, rest }   the words a series shares ("Harry Potter and the") and the ones that tell its books apart
//   piles(books, about) -> [[book]]               a long group as several piles of about that many, none of them a leftover of two
//   inverted(author) -> "Le Guin, Ursula K."      as a catalogue card says it
//   guides(books, sort, ctx) -> [{ label, i }]    the guide cards of a drawer: where each letter, year... starts, following the sort
//   wrap(text, chars) -> [line]
//   treemap(weights, W, H) -> [{ x, y, w, h }]    a cell per weight; together they fill the box
//   scatter(n, cell, seed) -> { pts: [[x, y]], gap }   n stars in a cell, loosely spread; neighbours in the list are neighbours in the sky
//   figure(pts) -> [[i, j]]                       the lines of a constellation: the shortest set of lines joining the points
//   labels(wanted, taken, view) -> [{ i, x, y }]  which titles fit, most wanted first, beside their star and over nothing else
//   random(seed) -> () => 0..1
import { finishedOn } from "./library.js?v=9f7ebb6a38";

export const random = seed => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const safe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function splitTitle(title, series) {
  const full = String(title || "").trim(), main = full.split(":")[0].trim();
  if (!series) return { lead: "", rest: main };
  const name = String(series).trim();
  if (main.toLowerCase() === name.toLowerCase() && full.includes(":")) return { lead: main, rest: full.slice(full.indexOf(":") + 1).trim() || main };
  const m = main.match(new RegExp(`^((?:the\\s+)?${safe(name.replace(/^the\s+/i, ""))}(?:\\s+and\\s+the|\\s+and|\\s*[,–-])?)\\s+(.{3,})$`, "i"));
  return m ? { lead: m[1], rest: m[2] } : { lead: "", rest: main };
}

export function piles(books, about = 12) {
  const n = Math.max(1, Math.round(books.length / about)), out = [];
  for (let k = 0, at = 0; k < n; k++) { const size = Math.ceil((books.length - at) / (n - k)); out.push(books.slice(at, at + size)); at += size; }
  return out;
}

const PARTICLES = new Set(["le", "la", "de", "du", "da", "di", "del", "van", "von", "der", "den", "ten"]);
export function inverted(author) {
  const w = String(author || "").trim().split(/\s+/).filter(Boolean); if (w.length < 2) return w[0] || "Anonymous";
  let k = w.length - 1; while (k > 1 && PARTICLES.has(w[k - 1].toLowerCase())) k--;
  return `${w.slice(k).join(" ")}, ${w.slice(0, k).join(" ")}`;
}

const letter = s => { const c = String(s || "").normalize("NFD").replace(/[^A-Za-z0-9]/g, "")[0]; return !c ? "?" : /\d/.test(c) ? "0-9" : c.toUpperCase(); };
export function guides(books, sort, ctx = {}) {
  const year = b => { const y = ctx.year?.(b); return y == null || y === "" ? "No year" : y < 0 ? "BCE" : y < 1000 ? "To 1000" : y < 1900 ? `${Math.floor(y / 100)}00s` : `${Math.floor(y / 10)}0s`; };
  const by = {
    finished: b => (finishedOn(b) || "").slice(0, 4) || "No date", rating: b => (b.rating ? `${Math.floor(b.rating)} star${Math.floor(b.rating) === 1 ? "" : "s"}` : "No stars"),
    old: year, long: b => { const p = ctx.pages?.(b); return !p ? "No pages" : p >= 1000 ? "1000 p." : p < 100 ? "Under 100 p." : `${Math.floor(p / 100)}00 p.`; },
    title: b => letter(String(b.title)), /* as the sort has it: "The" under T */ author: b => letter(String(b.author || "").split(" ").pop()), series: b => b.series || "Standalone",
  }[sort];
  const out = [], seen = new Set();
  if (!by) { if (books.length > 20) for (let i = 0; i < books.length; i += 10) out.push({ label: `No. ${i + 1}`, i }); }
  else books.forEach((b, i) => { const label = by(b); if (!seen.has(label)) { seen.add(label); out.push({ label, i }); } }); // one card per label
  return out;
}

export function wrap(text, chars) {
  const out = [""];
  for (const w of String(text).split(/\s+/)) { const l = out.at(-1); if (l && (l + " " + w).length > chars) out.push(w); else out[out.length - 1] = l ? l + " " + w : w; }
  return out;
}

// squarified: rows laid along the shorter side, each row grown while its cells get squarer
export function treemap(weights, W, H) {
  const out = [], sum = weights.reduce((a, b) => a + b, 0) || 1;
  const todo = weights.map((w, i) => ({ i, a: Math.max(w, 1e-6) / sum * W * H })).sort((a, b) => b.a - a.a || a.i - b.i);
  let x = 0, y = 0, w = W, h = H;
  const worst = (row, side) => { const s = row.reduce((n, c) => n + c.a, 0); return Math.max(...row.map(c => Math.max(side * side * c.a / (s * s), s * s / (side * side * c.a)))); };
  while (todo.length) {
    const side = Math.min(w, h), row = [todo.shift()];
    while (todo.length && worst([...row, todo[0]], side) <= worst(row, side)) row.push(todo.shift());
    const thick = row.reduce((n, c) => n + c.a, 0) / side; let at = 0;
    for (const c of row) { const len = c.a / thick; out[c.i] = w >= h ? { x, y: y + at, w: thick, h: len } : { x: x + at, y, w: len, h: thick }; at += len; }
    if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
  }
  return out;
}

export function scatter(n, cell, seed = 1) {
  const rnd = random(seed), cols = Math.max(1, Math.min(n, Math.round(Math.sqrt(n * cell.w / Math.max(1, cell.h))))), rows = Math.ceil(n / cols);
  const dx = Math.min(cell.w / cols, 120), dy = Math.min(cell.h / rows, 96), pts = [];
  const x0 = cell.x + cell.w / 2, y0 = cell.y + cell.h / 2 - rows * dy / 2;
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols), here = Math.min(cols, n - r * cols), k = i - r * cols, c = r % 2 ? here - 1 - k : k; // there and back, so a series runs on
    pts.push([x0 + (c - (here - 1) / 2) * dx + (rnd() - 0.5) * dx * 0.62, y0 + (r + 0.5) * dy + (rnd() - 0.5) * dy * 0.62]);
  }
  return { pts, gap: Math.min(dx, dy) };
}

export function figure(pts) {
  const out = [], left = new Set(pts.keys()); if (pts.length < 2) return out;
  const inn = [0]; left.delete(0);
  while (left.size) {
    let best = null;
    for (const i of inn) for (const j of left) { const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]); if (!best || d < best[2]) best = [i, j, d]; }
    out.push([best[0], best[1]]); inn.push(best[1]); left.delete(best[1]);
  }
  return out;
}

// wanted: [{ x, y, r, w, h }] in screen pixels, most wanted first; taken: boxes [x0, y0, x1, y1]; view: [W, H]
export function labels(wanted, taken, [W, H]) {
  const boxes = [...taken], out = [];
  const free = b => b[0] >= 4 && b[1] >= 4 && b[2] <= W - 4 && b[3] <= H - 4 && !boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
  wanted.forEach((l, i) => {
    const g = l.r + 4, tries = [[g, -l.h - 1], [g, 2], [-g - l.w, -l.h - 1], [-g - l.w, 2], [-l.w / 2, g], [-l.w / 2, -g - l.h]]; // upper right first, as on printed maps
    for (const [dx, dy] of tries) {
      const b = [l.x + dx, l.y + dy, l.x + dx + l.w, l.y + dy + l.h];
      if (free(b)) { boxes.push(b); out.push({ i, x: b[0], y: b[1] }); return; }
    }
  });
  return out;
}
