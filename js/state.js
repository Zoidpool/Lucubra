// Page state (GLOSSARY.md): what you're looking at and how it looks, kept in the address. Every rule for changing it
// lives here, so the filter bar, the rail, the presets strip, the palette and a saved view all change it the same way.
// Interface:
//   next(st, patch, shelves, { fresh }) -> { st, reopen }
//        the state after a change: picking which books (s) without a sort sets that list's own sort (query.sortFor);
//        the shelf arrangement is tidied (arrange.js); emptied values are dropped. fresh: start from nothing instead of
//        st (a new look at the library, e.g. after adding a book). reopen: the groups opened with "+N more" should close
//        (the books or the layout changed).
//   PRESETS: [[name, state]]          the saved views everyone has
//   applyPreset(st, i, shelves) -> st a preset, keeping how the books look (LOOK: layout, colours, room, covers)
//   whichView(st, mine) -> { preset, mine, known }   the preset and your own saved view (index, or -1) that st is;
//        known: either. Two states are the same view when they pick and arrange the same books, however they look.
//        mine: [{ n, h }] (your saved views, as stored)
//   ROOMS, roomOf(st) -> key, layoutOf(st) -> "shelf" | "covers" | "index" | "time" | "stack" | "sky" | "drawers"
//        the rooms (a whole look) and how the books are laid out in the current one (each room's first layout is its own)
// Pure: no page, no storage.
import { fromHash, toHash, sortFor } from "./query.js?v=a988927a2f";
import { tidy } from "./arrange.js?v=a988927a2f";

export function next(st, patch, shelves, { fresh = false } = {}) {
  const p = { ...patch };
  if ("s" in p && !("o" in p)) { p.o = sortFor(p.s); p.od = ""; }
  const out = tidy({ ...(fresh ? {} : st), ...p }, shelves);
  for (const k of Object.keys(out)) if (out[k] === "" || out[k] == null) delete out[k];
  return { st: out, reopen: fresh || "v" in p || "s" in p };
}

const Y = new Date().getFullYear();
const BASE = { s: "read", g: "shelf", o: "finished" };
export const PRESETS = [
  ["What I've read", {}],
  ["Read this year", { fin: String(Y), g: "finished", v: "index" }],
  ["Waiting for stars", { s: "unrated", g: "none", v: "index" }],
  ["The five-star shelf", { st: "5", g: "none", v: "covers" }],
  ["Next in a series I've started", { s: "pile", ser: "started", g: "series", o: "series", v: "covers" }],
  ["Short ones for a weekend", { s: "pile", len: "short", g: "none", o: "smart", v: "covers" }],
  ["Doorstoppers", { s: "pile", len: "long", g: "none", o: "long", v: "shelf" }],
  ["By author", { g: "author", o: "series", v: "shelf", ar: "labels" }],
  ["By size, slim to doorstopper", { g: "size", o: "short", v: "shelf", ar: "" }],
  ["Everything, by when it was written", { s: "all", o: "old", v: "time" }],
  ["My reading as a spectrum", { g: "none", o: "colour", v: "shelf", ar: "" }],
];
const LOOK = ["v", "ax", "cb", "ar", "th", "cv"]; // how the books look: kept when you switch views, ignored when comparing them
const lookOf = st => Object.fromEntries(LOOK.filter(k => k !== "ax" && st[k]).map(k => [k, st[k]]));
const same = s => toHash(Object.fromEntries(Object.entries(s).filter(([k, v]) => !LOOK.includes(k) && v !== "" && v != null).sort()));

export function applyPreset(st, i, shelves) {
  return next({ ...BASE, ...lookOf(st) }, { o: BASE.o, ...PRESETS[i][1] }, shelves).st;
}

export function whichView(st, mine = []) {
  const cur = same(st);
  const preset = PRESETS.findIndex(([, p]) => same({ ...BASE, ...p }) === cur);
  const own = mine.findIndex(p => same(fromHash(p.h)) === cur);
  return { preset, mine: own, known: preset >= 0 || own >= 0 };
}

export const ROOMS = {
  library: { name: "Library", view: "Shelf", layout: "shelf" },
  stack: { name: "The pile", view: "Pile", layout: "stack" },
  sky: { name: "Night sky", view: "Sky", layout: "sky" },
  catalogue: { name: "Card catalogue", view: "Drawers", layout: "drawers" },
};
export const roomOf = st => (ROOMS[st.th] ? st.th : "library");
export const layoutOf = st => (st.v === "shelf" || !st.v ? ROOMS[roomOf(st)].layout : st.v);
