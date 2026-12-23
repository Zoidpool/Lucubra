// Defer: groups below the first one skip layout and painting while they're off-screen (content-visibility: auto, set in index.html
// on .cgroup + .cgroup, .igroup + .igroup and .sgroup + .sgroup, 16 and 23 Dec 2026). A skipped group needs a height guess, or the scrollbar jumps as groups
// come into view; this gives each one a guess from its number of books, measured on the first group (which is always laid out).
// Interface: estimate(el, groupSel, itemSel)  after a view has filled el: sets each later group's contain-intrinsic-size.
//   "auto" in front of the guess lets the browser keep a group's real height once it has been shown.
export function estimate(el, groupSel, itemSel) {
  const groups = el.querySelectorAll(groupSel);
  if (groups.length < 2) return;
  const items = groups[0].querySelectorAll(itemSel);
  if (!items.length) return;
  const box = groups[0].getBoundingClientRect();
  let first = items[0].getBoundingClientRect(), last = items[items.length - 1].getBoundingClientRect();
  if (last.top < first.top) [first, last] = [last, first]; // a pile is built from the bottom up
  let cols = 1;
  while (cols < items.length && Math.abs(items[cols].getBoundingClientRect().top - first.top) < 2) cols++;
  const rows = Math.ceil(items.length / cols);
  const rowH = rows > 1 ? (last.top - first.top) / (rows - 1) : first.height * 1.08;
  const head = first.top - box.top, tail = Math.max(0, box.bottom - last.bottom);
  for (let i = 1; i < groups.length; i++) {
    const n = groups[i].querySelectorAll(itemSel).length;
    const h = Math.round(head + Math.max(1, Math.ceil(n / cols)) * rowH + tail);
    groups[i].style.containIntrinsicSize = `auto none auto ${h}px`;
  }
}
