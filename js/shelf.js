// Shelf: the 3D bookcase.
// Interface: createShelf(el, { covers, onOpen }) -> { render(groups, { arrange, merge, width, empty }), spotlight(ids, chosenId) -> Promise<el>, find(id), highlight(id) }
//  - groups: [{ label, sub, books, total, ink, tail, foldable, folded }]. arrange "upright" (default): each book is a real
//    <button> built as a CSS 3D box (spine, front cover, back, page top). "stacks": books lie flat in piles of up to eight,
//    spines out. "labelled": a title over every group, short groups sharing a shelf. merge { title, sub }: every group on one
//    run of shelves with a divider before each.
//  - foldable groups get a data-fold control (the divider, or a button by the title); a folded group shows its divider or
//    title with a tucked-away note and no books. The caller handles the click and decides what is folded.
//  - Every spine carries the codes.js marks, an era binding (raised ribs, dark label or plain cloth) and the copies you own (codes.ownClass).
//  - Arrow keys move along the shelf; Home and End jump to its ends.
//  - Hover pulls a book out and turns its cover toward you; neighbours lean away (pure CSS, :has()).
//  - The whole case tilts a little toward the pointer. Nothing here uses overflow on a 3D parent (it would flatten the 3D).

import { ownedSay } from "./library.js?v=18afb2a772";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// A book's front cover (with its back and page top) is drawn only when it can be seen: hover, focus, or a book picked, lit or just shelved (face()). It is
// hidden behind the spine otherwise, and drawing all of them made every switch to the shelf lay out ~10 extra elements per book:
// 3 s on a phone for an 800-book library (16 Dec 2026). faces holds each book's drawing until then; render() empties it.
const faces = new Map();
export function face(bk) {
  const bx = bk?.querySelector?.(":scope > .bx");
  if (!bx || bx.querySelector(":scope > .fc")) return;
  const draw = faces.get(bk.dataset.book);
  if (draw) bx.insertAdjacentHTML("beforeend", `<span class="f fc">${draw()}</span><span class="f bc"></span><span class="f tp"></span>`);
}

export function bookHTML(b, covers, extra = "") {
  const { h, t, w } = covers.dims(b);
  const era = covers.codes.era(b);
  const cls = ["bk", "s-" + b.status, era && "e-" + era, b.favorite && "fav", b.status === "reading" && "rd", b.status === "recommended" && "wish", b.rating === 5 && "five", covers.codes.ownClass(b), ...covers.codes.markClasses(b), extra].filter(Boolean).join(" ");
  faces.set(b.id, () => covers.front(b));
  return `<button class="${cls}" data-book="${esc(b.id)}" style="--h:${h}px;--t:${t}px;--w:${w}px;${covers.paint(b)}" aria-label="${esc(b.title)} by ${esc(b.author || "unknown")}${ownedSay(b)}">
    <span class="bx"><span class="f sp">${covers.spine(b)}</span></span>
  </button>`;
}

// A book lying flat: its spine faces you, the title runs left to right. Piles lean a little, by a stable amount per book.
export function layHTML(b, covers, i) {
  const { h, t } = covers.dims(b), era = covers.codes.era(b);
  const hs = [...String(b.id)].reduce((n, c) => n * 31 + c.charCodeAt(0) | 0, 7);
  const cls = ["lay", "s-" + b.status, era && "e-" + era, b.favorite && "fav", covers.codes.ownClass(b), ...covers.codes.markClasses(b)].filter(Boolean).join(" ");
  return `<button class="${cls}" data-book="${esc(b.id)}" style="--h:${h}px;--t:${t}px;--dx:${(hs % 13) - 6}px;--rot:${((hs >> 4) % 5 - 2) * .5}deg;--i:${i};${covers.paint(b)}" aria-label="${esc(b.title)} by ${esc(b.author || "unknown")}${ownedSay(b)}">
    <span class="sp">${covers.spine(b)}</span></button>`;
}

export function createShelf(el, { covers, onOpen }) {
  el.classList.add("case");
  el.addEventListener("click", e => { const b = e.target.closest("[data-book]"); if (b) onOpen(b.dataset.book, b); });
  for (const ev of ["pointerover", "focusin"]) el.addEventListener(ev, e => face(e.target.closest?.(".bk")));

  // a lamp glow follows the pointer (.case::before reads --lx / --ly; they are registered as not inherited in index.html, so
  // the books inside the case aren't restyled on every move). The tilt variables --rx / --ry that used to be set here had no CSS
  // reading them and were removed on 16 Dec 2026.
  let raf = 0;
  el.addEventListener("pointermove", e => {
    if (calm() || e.pointerType !== "mouse") return;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--lx", (e.clientX - r.left) + "px");
      el.style.setProperty("--ly", (e.clientY - r.top) + "px");
    });
  });

  const PILE = 8;
  // A divider stands on the shelf like a book: a card in the group's colour, its name running up it.
  // a divider is a button: it tucks its group's books away behind it (g.folded: drawn as a stack of spine edges) or brings them back
  const sep = g => { const n = g.total || g.books.length;
    if (!g.foldable) return `<span class="sep" role="separator" aria-label="${esc(g.label)}, ${n} book${n === 1 ? "" : "s"}" style="--c:${g.ink || "#4d2e1a"};--fs:${g.label.length > 26 ? 12 : g.label.length > 17 ? 13 : 15}px"><span class="sep-c"><span class="sep-t">${esc(g.label)}</span><small>${n}</small></span></span>`;
    return `<button type="button" class="sep${g.folded ? " sep-folded" : ""}" data-fold="${esc(g.label)}" aria-expanded="${!g.folded}" aria-label="${esc(g.label)}, ${n} book${n === 1 ? "" : "s"}: ${g.folded ? "take them out" : "put them away behind the divider"}" title="${g.folded ? "Take the books out" : "Tuck these books behind the divider"}" style="--c:${g.ink || "#4d2e1a"};--fs:${g.label.length > 26 ? 12 : g.label.length > 17 ? 13 : 15}px;--n:${Math.min(9, Math.max(3, Math.round(Math.sqrt(n) * 1.5)))}">${g.folded ? `<span class="sep-stack" aria-hidden="true"></span>` : ""}<span class="sep-c"><span class="sep-t">${esc(g.label)}</span><small>${n}</small></span></button>`; };
  // a group's title plate; a foldable group gets a button to tuck its books away (or take them out)
  const plaque = g => `<header class="plaque"><span>${esc(g.label)}</span>${g.sub ? ` <small>${esc(g.sub)}</small>` : ""}${g.foldable
    ? ` <button type="button" class="sh-fold" data-fold="${esc(g.label)}" aria-expanded="${!g.folded}">${g.folded ? "Take them out" : "Tuck away"}</button>` : ""}</header>`;
  const tuckedNote = g => `<p class="sh-tnote">${g.total} book${g.total === 1 ? "" : "s"} tucked away.</p>`;
  function render(groups, { empty = "Nothing on these shelves yet.", arrange = "upright", merge = null, width = 1000 } = {}) {
    faces.clear();
    el.classList.toggle("stacked", arrange === "stacks");
    // labelled: a title over every group; a group too long for one shelf gets its own bay,
    // short groups that follow share a shelf, side by side, with an upright between them
    if (arrange === "labelled" && groups.length) {
      const longest = t => Math.max(...String(t).split(/\s+/).map(w => w.length));
      // a part is as wide as its books; the title wraps onto two or three lines instead of widening it
      const wOf = g => Math.max(g.books.reduce((n, b) => n + covers.dims(b).t + 1, 0) + (g.tail ? 110 : 0) + 24, longest(g.label) * 12 + 24, 96);
      const rows = []; let cur = null, used = 0;
      for (const g of groups) {
        const w = wOf(g);
        if (w > width) { rows.push({ big: g }); cur = null; continue; }
        if (!cur || used + w + 16 > width) { cur = []; rows.push(cur); used = 0; }
        cur.push(g); used += w + 16;
      }
      const head = plaque;
      const shelfOf = g => g.folded ? tuckedNote(g) : `<div class="shelves">${g.books.map(b => bookHTML(b, covers)).join("")}${g.tail || ""}</div>`;
      el.innerHTML = rows.map(r => r.big ? `<section class="bay">${head(r.big)}${shelfOf(r.big)}</section>`
        : `<section class="bay mix" style="grid-template-columns:${r.map((g, i) => i === r.length - 1 ? "minmax(0,1fr)" : `minmax(0,${wOf(g)}px)`).join(" 16px ")}">${r.map(g => `<div class="part">${head(g)}${shelfOf(g)}</div>`).join(`<i class="upright" aria-hidden="true"></i>`)}</section>`).join("");
      return;
    }
    // merged: every group shares one run of shelves, a divider before each, so small groups don't each take a whole bay
    if (merge && arrange !== "stacks" && groups.length) {
      el.innerHTML = `<section class="bay merged"><header class="plaque"><span>${esc(merge.title)}</span>${merge.sub ? `<small>${esc(merge.sub)}</small>` : ""}</header>
        <div class="shelves">${groups.map(g => (g.label ? sep(g) : "") + (g.folded ? "" : g.books.map(b => bookHTML(b, covers)).join("") + (g.tail || ""))).join("")}</div></section>`;
      return;
    }
    const body = g => g.folded ? tuckedNote(g) : arrange === "stacks"
      ? `<div class="piles">${Array.from({ length: Math.ceil(g.books.length / PILE) }, (_, p) => `<div class="pile">${g.books.slice(p * PILE, p * PILE + PILE).reverse().map((b, i) => layHTML(b, covers, i)).join("")}</div>`).join("")}</div>`
      : `<div class="shelves">${g.books.map(b => bookHTML(b, covers)).join("")}</div>`;
    el.innerHTML = groups.length ? groups.map(g => `
      <section class="bay">
        ${plaque(g)}
        ${body(g)}
      </section>`).join("") : `<p class="empty">${esc(empty)}</p>`;
  }

  // arrow keys walk along the books in reading order
  el.addEventListener("keydown", e => {
    const cur = e.target.closest("[data-book]"); if (!cur) return;
    const all = [...el.querySelectorAll("[data-book]")], i = all.indexOf(cur);
    const j = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: all.length - 1 }[e.key];
    if (j == null) return;
    e.preventDefault(); all[Math.max(0, Math.min(all.length - 1, j))]?.focus();
  });

  const find = id => el.querySelector(`[data-book="${CSS.escape(id)}"]`);

  function highlight(id) {
    const b = find(id);
    if (!b) return;
    b.scrollIntoView({ block: "center", behavior: calm() ? "auto" : "smooth" });
    b.classList.add("glow");
    setTimeout(() => b.classList.remove("glow"), 2600);
  }

  // The lamp sweeps across candidate books and comes to rest on the chosen one, which slides out.
  async function spotlight(ids, chosenId) {
    const lamp = document.createElement("div");
    lamp.className = "sweep";
    document.body.appendChild(lamp);
    const target = find(chosenId);
    const path = ids.map(find).filter(Boolean).sort(() => Math.random() - 0.5).slice(0, 7);
    if (target) path.push(target);
    el.classList.add("dim");
    for (let i = 0; i < path.length; i++) {
      const r = path[i].getBoundingClientRect();
      lamp.style.left = r.left + r.width / 2 + "px";
      lamp.style.top = r.top + r.height / 2 + "px";
      face(path[i]); path[i].classList.add("lit");
      await new Promise(res => setTimeout(res, calm() ? 40 : 170 + i * 35));
      if (path[i] !== target) path[i].classList.remove("lit");
    }
    face(target); target?.classList.add("picked");
    setTimeout(() => { el.classList.remove("dim"); lamp.remove(); target?.classList.remove("lit", "picked"); }, 4200);
    return target;
  }

  return { render, spotlight, find, highlight };
}
