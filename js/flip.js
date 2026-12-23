// Flip: change the page and let every book that stays in view travel to its new place.
// Interface: snapshot(root) -> where the books on screen are now; morph(root, change, before = snapshot(root)) — change()
//   rebuilds the DOM under root; books are matched by data-book. Take the snapshot before touching anything else on the page:
//   measuring after the room or the header has changed lays the old books out a second time (0.4 s in the pile, 23 Dec 2026).
//   Books that were on screen glide from their old box to the new one; books new to the screen rise in, a few at a time.
//   Anything inside [data-noflip] (the sky map, the card drawer) is left to animate itself.
//   Books in a group the browser is skipping (content-visibility: auto, off-screen: see js/defer.js) are passed over without
//   being measured: measuring one would make the browser lay out its whole group, which on a big library (800 books, 10,000
//   elements) cost most of a second per click (16 Dec 2026).
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const onScreen = r => r.bottom > -80 && r.top < innerHeight + 80 && r.right > -80 && r.left < innerWidth + 80;
const skipped = el => el.checkVisibility ? !el.checkVisibility({ contentVisibilityAuto: true }) : false;

export function snapshot(root) {
  const before = new Map();
  if (calm()) return before;
  for (const el of root.querySelectorAll("[data-book]")) {
    if (before.has(el.dataset.book) || el.closest("[data-noflip]") || skipped(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width && onScreen(r)) before.set(el.dataset.book, r);
    if (before.size > 220) break;
  }
  return before;
}

export function morph(root, change, before = snapshot(root)) {
  if (calm()) return change();
  const out = change();
  // measure every book first, animate after: an animation started between two measurements makes the browser restyle for each book
  let fresh = 0, moved = 0;
  const plays = [];
  const seen = new Set();
  for (const el of root.querySelectorAll("[data-book]")) {
    const id = el.dataset.book;
    if (seen.has(id) || el.closest("[data-noflip]") || skipped(el)) continue; seen.add(id);
    const r = el.getBoundingClientRect();
    if (!r.width || !onScreen(r)) continue;
    const a = before.get(id);
    if (a && moved < 220) {
      moved++;
      const dx = a.left - r.left, dy = a.top - r.top, sx = a.width / r.width, sy = a.height / r.height;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sx - 1) < .01) continue;
      plays.push([el, [{ transformOrigin: "0 0", transform: `translate(${dx}px,${dy}px) scale(${sx},${sy})` }, { transformOrigin: "0 0", transform: "none" }],
        { duration: 620, easing: "cubic-bezier(.2,.8,.2,1)", delay: Math.min(moved, 60) * 4 }]);
    } else if (fresh < 80) {
      plays.push([el, [{ opacity: 0, transform: "translateY(26px)" }, { opacity: 1, transform: "none" }],
        { duration: 520, easing: "cubic-bezier(.2,.8,.2,1)", delay: 120 + fresh++ * 14, fill: "backwards" }]);
    }
  }
  for (const [el, frames, how] of plays) el.animate(frames, how);
  return out;
}
