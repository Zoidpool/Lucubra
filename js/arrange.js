// Shelf arrangement (GLOSSARY.md): which shelves are raised (and in what order), hidden, and tucked. It lives in the address
// as st.top ("A|B", in the order raised), st.c (the shelves shown: the Shelf facet; "" = all) and st.fold ("A|B").
// Every rule about them lives here, so a click, a saved view and an edited address all come out the same.
// Interface:
//   shelvesOf(books) -> [name]                      every shelf in the library (what `shelves` means below)
//   read(st, shelves) -> { active, top, fold, shown(v) }
//        active: only while grouped by shelf; otherwise top and fold are [] (but stay in the address for later).
//        A hidden shelf is never in top or fold; names this library doesn't have are left out (not erased).
//   move(st, m, shelves) -> { patch, raised, refused }   m: { raise: v } | { hide: v } | { tuck: v } | { reset: true }
//        raise: brings v to the top, or sends it back if it is already there. Raising also groups by shelf, leaves the
//               timeline and shows v if it was hidden. raised: true when v went up (the page scrolls to it).
//        hide:  hides v, or shows it again. Hiding lowers and untucks it. refused: "last-shelf" (patch {}) when v is the
//               only shelf shown.
//        tuck:  tucks v's books away behind its divider, or takes them out.   reset: clears all three.
//        patch is what changes in the state (an emptied list is "").
//   tidy(st, shelves) -> st                          the same rules for a state from a saved view or an edited address
//   arrange(result, st, shelves) -> result           after query.run: raised shelves first, in order; while active every
//        named group is { foldable }, a tucked one also { tucked: n } (its books stay: the views that draw dividers
//        leave them out, the other rooms still show them); away: Set of tucked book ids (Pick for me and the key skip them)
//   isArranged(st) -> bool                           anything for "all shelves" to clear
// Pure: no page, no storage.
import { vals } from "./query.js?v=0c97cf25e5";

const split = s => (s ? String(s).split("|").filter(Boolean) : []);
const join = xs => xs.join("|");
const without = (xs, v) => xs.filter(x => x !== v);

export const shelvesOf = books => [...new Set(books.map(b => b.category || "Other"))];

const shownBy = st => { const on = st.c ? vals("c", st.c) : null; return v => !on || on.includes(v); };

export function read(st, shelves) {
  const shown = shownBy(st), active = st.g === "shelf";
  const keep = v => shelves.includes(v) && shown(v);
  return { active, shown, top: active ? split(st.top).filter(keep) : [], fold: active ? split(st.fold).filter(keep) : [] };
}

// the shown list as the Shelf facet writes it: "" when every shelf is shown; names this library lacks are kept
function shownValue(next, shelves) {
  if (shelves.every(x => next.includes(x))) return "";
  return join([...shelves.filter(x => next.includes(x)), ...next.filter(x => !shelves.includes(x))]);
}

export function move(st, m, shelves) {
  const a = read(st, shelves), top = split(st.top), fold = split(st.fold);
  if (m.reset) return { patch: { c: "", top: "", fold: "" }, raised: false };
  if (m.tuck != null) {
    const v = m.tuck;
    return { patch: { fold: join(fold.includes(v) ? without(fold, v) : [...fold, v]) }, raised: false };
  }
  if (m.hide != null) {
    const v = m.hide, cur = st.c ? vals("c", st.c) : shelves.slice();
    if (!a.shown(v)) return { patch: { c: shownValue([...cur, v], shelves) }, raised: false };
    const next = without(cur, v);
    if (!next.some(x => shelves.includes(x))) return { patch: {}, raised: false, refused: "last-shelf" };
    return { patch: { c: shownValue(next, shelves), top: join(without(top, v)), fold: join(without(fold, v)) }, raised: false };
  }
  if (m.raise != null) {
    const v = m.raise;
    if (a.top.includes(v)) return { patch: { top: join(without(top, v)) }, raised: false };
    return {
      patch: {
        top: join(top.includes(v) ? top : [...top, v]), g: "shelf",
        ...(st.v === "time" ? { v: "shelf" } : {}),
        ...(a.shown(v) ? {} : { c: shownValue([...(st.c ? vals("c", st.c) : []), v], shelves) }),
      },
      raised: true,
    };
  }
  return { patch: {}, raised: false };
}

export function tidy(st, shelves) {
  if (!st.c) return st;
  const shown = shownBy(st), hidden = v => shelves.includes(v) && !shown(v);
  const out = { ...st, top: join(split(st.top).filter(v => !hidden(v))), fold: join(split(st.fold).filter(v => !hidden(v))) };
  for (const k of ["top", "fold"]) if (!out[k]) delete out[k];
  return out;
}

export function arrange(r, st, shelves) {
  const a = read(st, shelves);
  if (!a.active) return { ...r, away: new Set() };
  const at = l => { const i = a.top.indexOf(l); return i < 0 ? a.top.length : i; };
  const groups = [...r.groups].sort((x, y) => at(x.label) - at(y.label))
    .map(g => (!g.label ? g : { ...g, foldable: true, ...(a.fold.includes(g.label) ? { tucked: g.books.length } : {}) }));
  return { ...r, groups, away: new Set(groups.filter(g => g.tucked).flatMap(g => g.books.map(b => b.id))) };
}

export const isArranged = st => !!(st.c || st.top || st.fold);
