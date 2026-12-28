// Views: four ways to lay out the same books. Every book element carries data-book, so flip.js can move it between views.
// Interface: createViews({ covers, onOpen, name }) -> { render(el, result, state, ui), highlight(ids | null), find(id), spotlight(ids, id) }
//   result comes from query.run(); ui holds per-view settings (cover size, selection, expanded groups).
//   highlight(ids) dims every other book on the stage (the key uses it); null clears it.
//   Hovering or focusing a book on the shelf or the timeline shows a card with what its spine can't fit.
import { createShelf } from "./shelf.js?v=8b8be10342";
import { STATUS, ownFinish, fmtFinished, ownedLine, ownedSay } from "./library.js?v=8b8be10342";
import { whose } from "./profile.js?v=8b8be10342";
import { createRoomViews } from "./roomviews.js?v=8b8be10342";
import { clothOf } from "./covers.js?v=8b8be10342";
import { sortOf } from "./query.js?v=8b8be10342";
import { estimate } from "./defer.js?v=8b8be10342";
import { layoutOf } from "./state.js?v=8b8be10342";
import { view as starView, input as starInput } from "./stars.js?v=8b8be10342";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const yr = y => (y == null || y === "" ? "" : +y < 0 ? Math.abs(+y) + " BCE" : String(y));
const CAP = 96;
const finLabel = f => fmtFinished(f, "short");

export function createViews({ covers, onOpen, name = () => "" }) {
  const caseEl = document.createElement("div");
  const shelf = createShelf(caseEl, { covers, onOpen: (id, el) => onOpen(id, el) });
  const peek = document.createElement("div");
  peek.className = "peek"; peek.setAttribute("aria-hidden", "true");
  document.body.appendChild(peek);
  let last = null;
  const rooms = createRoomViews({ covers, rerender: () => last && render(...last) });
  const talk = document.createElement("div");
  talk.className = "talk"; talk.setAttribute("aria-hidden", "true");
  document.body.appendChild(talk);
  let items = new Map(), stageEl = null;
  const stars = n => starView(n, "tstars");
  function showTalk(el) {
    const b = items.get(el.dataset.book); if (!b) return;
    const y = covers.yearOf(b), p = covers.pagesOf(b);
    talk.innerHTML = `<b>${esc(b.title)}</b><span class="ta">${esc(b.author || "")}</span>
      <span class="tkm"><i class="tsw" style="${covers.paint(b)}"></i>${esc(b.category || "Other")}</span>
      <span class="tkm"><i class="pill ${b.status}">${STATUS[b.status]}</i>${stars(b.rating)}${b.favorite ? `<span class="tfav">Favourite</span>` : ""}</span>
      <span class="tkm dim">${[b.series ? `${b.series}${b.seriesIndex ? " " + b.seriesIndex : ""}` : "", yr(y), p ? p + " pages" : ""].filter(Boolean).map(esc).join(", ")}</span>${ownedLine(b) ? `<span class="tkm dim">I own it: ${esc(ownedLine(b))}</span>` : ""}`;
    const r = el.getBoundingClientRect(), w = talk.offsetWidth || 260;
    const x = Math.max(10, Math.min(innerWidth - w - 10, r.left + r.width / 2 - w / 2));
    const above = r.top - talk.offsetHeight - 14 > 70;
    talk.style.transform = `translate(${x}px, ${above ? r.top - talk.offsetHeight - 14 : r.bottom + 14}px)`;
    talk.classList.add("on");
  }
  const hideTalk = () => talk.classList.remove("on");
  addEventListener("scroll", hideTalk, { passive: true });

  const head = (g, n) => !g.label ? "" : g.tucked
    ? `<h3 class="gh"><span>${esc(g.label)}</span><small>${g.tucked} book${g.tucked === 1 ? "" : "s"} tucked away</small><button type="button" class="more" data-fold="${esc(g.label)}">Take them out</button></h3>`
    : `<h3 class="gh"><span>${esc(g.label)}</span><small>${n} book${n === 1 ? "" : "s"}</small></h3>`;
  const more = (g, ui) => g.books.length > CAP && !ui.open.includes(g.label || "_") ? `<button type="button" class="more" data-more="${esc(g.label || "_")}">Show all ${g.books.length}</button>` : "";
  const capped = (g, ui) => ui.open.includes(g.label || "_") ? g.books : g.books.slice(0, CAP);

  // ---------- shelf ----------
  const NOUN = { shelf: "shelves", author: "authors", series: "series", decade: "eras", stars: "ratings", finished: "months", size: "sizes" };
  function shelfView(el, r, st, ui) {
    const stacks = st.ar === "stacks", labelled = st.ar === "labels", one = r.groups.length === 1 && !r.groups[0].label;
    const groups = r.groups.map(g => { const n = g.tucked ?? g.books.length; return { label: g.label || "Every book", sub: g.tucked ? `${n} book${n === 1 ? "" : "s"} tucked away` : `${n} book${n === 1 ? "" : "s"}`, books: capped(g, ui), total: n,
      ink: st.g === "shelf" ? clothOf(g.label) : covers.cloth(g.books[0]),
      foldable: !!g.foldable, folded: !!g.tucked,
      tail: stacks ? "" : g.books.length > CAP && !ui.open.includes(g.label || "_") ? `<button type="button" class="more inrow" data-more="${esc(g.label || "_")}">+${g.books.length - CAP} more</button>` : "" }; });
    if (one && !labelled) groups[0].label = "";
    const merge = { title: one ? "Every book" : r.groups.length === 1 ? "One bookcase" : `${r.groups.length} ${NOUN[st.g] || "groups"}, one bookcase`, sub: `${r.total} book${r.total === 1 ? "" : "s"}` };
    if (name() && !one) Object.assign(merge, { title: `${whose(name())} bookcase`, sub: `${r.groups.length} ${r.groups.length === 1 ? "shelf" : NOUN[st.g] || "groups"}, ${merge.sub}` });
    shelf.render(groups, { arrange: stacks ? "stacks" : labelled ? "labelled" : "upright", merge, width: Math.max(260, (el.clientWidth || 1000) - 96) });
    el.textContent = "";
    el.appendChild(caseEl);
    if (stacks) caseEl.querySelectorAll(".bay").forEach((bay, i) => bay.insertAdjacentHTML("beforeend", more(r.groups[i], ui)));
  }

  // ---------- covers ----------
  function coversView(el, r, st, ui) {
    el.innerHTML = r.groups.map(g => `<section class="cgroup">${head(g, g.books.length)}
      <div class="wall" style="--cs:${ui.size}px">${capped(g, ui).map(b => `<button type="button" class="tile" data-book="${esc(b.id)}" style="${covers.paint(b)}" aria-label="${esc(b.title)} by ${esc(b.author)}${ownedSay(b)}">
        <span class="tl">${covers.front(b)}<i class="glare"></i>${ownedLine(b) ? `<i class="tdig ${covers.codes.ownClass(b)}">${ownedLine(b)}</i>` : ""}${b.status === "reading" ? `<i class="prog" style="--p:${b.pages ? Math.min(100, Math.round(100 * (b.currentPage || 0) / b.pages)) : 0}%"></i>` : ""}</span>
        <span class="cap"><b>${esc(b.title)}</b><span>${esc(b.author)}</span>${b.rating ? starView(b.rating, "st") : ""}</span></button>`).join("")}</div>${more(g, ui)}</section>`).join("");
    estimate(el, ".cgroup", ".tile");   // off-screen groups skip layout (defer.js)
    el.onpointermove = e => {
      const t = e.target.closest(".tile"); if (!t || e.pointerType !== "mouse") return;
      const b = t.getBoundingClientRect(), x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height;
      t.style.setProperty("--tx", ((x - .5) * 20).toFixed(1) + "deg"); t.style.setProperty("--ty", ((.5 - y) * 20).toFixed(1) + "deg");
      t.style.setProperty("--gx", (x * 100).toFixed(0) + "%"); t.style.setProperty("--gy", (y * 100).toFixed(0) + "%");
    };
    el.onpointerout = e => { const t = e.target.closest(".tile"); if (t && !t.contains(e.relatedTarget)) { t.style.removeProperty("--tx"); t.style.removeProperty("--ty"); } };
  }

  // ---------- index ----------
  function indexView(el, r, st, ui) {
    const sel = ui.selecting, pick = new Set(ui.picked);
    // column headings sort the list: click one to sort by it, again to reverse it
    const so = sortOf(st);
    const col = (k, l, cls = "") => { const on = so.key === k; return `<button type="button" class="ih ${cls}${on ? " on" : ""}" data-sort="${k}" aria-sort="${on ? (so.rev ? "descending" : "ascending") : "none"}" title="Sort by ${l.toLowerCase()}">${l}<i aria-hidden="true" class="${on && so.rev ? "up" : ""}"></i></button>`; };
    const headRow = `<div class="ihead${sel ? " sel" : ""}" role="group" aria-label="Sort the list">${sel ? "<span></span>" : ""}${col("title", "Title")}${col("author", "Author", "au")}${col("old", "Year", "yr")}${col("long", "Pages", "pp")}${col("rating", "Stars", "rs")}<span class="ss">${col("status", "Status")}${col("finished", "Finished")}</span></div>`;
    el.innerHTML = headRow + r.groups.map(g => `<section class="igroup">${head(g, g.books.length)}<div class="rows" role="list">${capped(g, ui).map(b => {
      const rateable = ["read", "reading", "dropped"].includes(b.status), f = ownFinish(b);
      return `<div class="irow${pick.has(b.id) ? " picked" : ""}" role="listitem" tabindex="0" data-book="${esc(b.id)}" data-cue="${sel ? "Select" : "Open"}" style="${covers.paint(b)}">
        ${sel ? `<span class="tk" aria-hidden="true"></span>` : ""}
        <span class="ti"><b title="${esc(b.title)}">${esc(b.title)}</b><small><i class="tsw"></i>${esc(b.category || "Other")}${b.series ? `, ${esc(b.series)}${b.seriesIndex ? " " + esc(b.seriesIndex) : ""}` : ""}${b.favorite ? `, <span class="tfav">favourite</span>` : ""}${ownedLine(b) ? `, <span class="town">own: ${esc(ownedLine(b))}</span>` : ""}</small></span>
        <span class="au">${esc(b.author)}</span>
        <span class="yr">${esc(yr(covers.yearOf(b)))}</span>
        <span class="pp">${covers.pagesOf(b) ? covers.pagesOf(b) + " pp" : ""}</span>
        <span class="rs" data-noopen data-cue="">${rateable ? starInput(b.rating, "", `Rate ${esc(b.title)}`) : ""}</span>
        <span class="ss"><i class="pill ${b.status}">${STATUS[b.status]}</i>${b.status === "read" ? `<button type="button" class="fin${f ? "" : " none"}" data-fin data-noopen data-cue="${f ? "Change" : "Add"}" aria-label="${f ? "Finished " + esc(finLabel(f)) + ". Change the date" : "Add the date you finished it"}">${f ? esc(finLabel(f)) : "Add finish date"}</button>` : ""}</span>
      </div>`; }).join("")}</div>${more(g, ui)}</section>`).join("");
    estimate(el, ".igroup", ".irow");   // off-screen groups skip layout (defer.js)
    // the cover follows the pointer along the rows and leans with its speed
    let lx = 0, cur = null;
    el.onpointermove = e => {
      if (e.pointerType !== "mouse") return;
      const row = e.target.closest(".irow");
      if (!row || e.target.closest(".rs,.ss")) { peek.classList.remove("on"); cur = null; return; }
      if (row !== cur) { cur = row; const b = r.items.find(x => x.id === row.dataset.book); peek.innerHTML = b ? covers.front(b) : ""; peek.style.setProperty("--c", b ? covers.cloth(b) : "#333"); }
      const v = Math.max(-18, Math.min(18, (e.clientX - lx) * 0.9)); lx = e.clientX;
      peek.style.transform = `translate(${e.clientX + 28}px, ${e.clientY - 120}px) rotate(${v}deg)`;
      peek.classList.add("on");
    };
    el.onpointerleave = () => { peek.classList.remove("on"); cur = null; };
  }

  // ---------- timeline ----------
  function timeView(el, r, st, ui) {
    const fin = st.ax === "finished";
    const when = b => { if (!fin) return covers.yearOf(b); const d = r.fin(b); return d ? new Date(d).getTime() : null; };
    const bs = r.items.filter(b => when(b) != null).sort((a, b) => when(a) - when(b));
    let X, ticks = [], eras = [];
    if (fin && bs.length) {
      const t0 = new Date(new Date(when(bs[0])).getFullYear(), 0, 1).getTime(), t1 = Date.now() + 30 * 864e5;
      const months = Math.max(1, (t1 - t0) / (30.44 * 864e5)), W = Math.max(1600, months * 30, bs.length * 34), perMonth = (W - 120) / months;
      X = t => 60 + (W - 120) * (t - t0) / (t1 - t0);
      // label as often as the labels fit: every month, every quarter or only each January
      const step = perMonth >= 44 ? 1 : perMonth >= 16 ? 3 : 12;
      for (let d = new Date(t0); d.getTime() < t1; d.setMonth(d.getMonth() + step)) ticks.push([d.getTime(), d.getMonth() === 0 ? String(d.getFullYear()) : d.toLocaleDateString("en-GB", { month: "short" })]);
      for (let y = new Date(t0).getFullYear(); y <= new Date().getFullYear(); y++) eras.push([new Date(y, 0, 1).getTime(), new Date(y + 1, 0, 1).getTime(), String(y)]);
    } else {
      const seg = [[-1300, 0], [0, 420], [1400, 760], [1700, 1000], [1800, 1280], [1900, 1980], [2030, 3580]];
      X = y => { for (let i = 1; i < seg.length; i++) if (y <= seg[i][0]) { const [a, fa] = seg[i - 1], [b, fb] = seg[i]; return 60 + fa + (fb - fa) * (y - a) / (b - a); } return 3640; };
      ticks = [-1000, -500, 0, 500, 1000, 1500, 1700, 1800, 1850, 1900, 1920, 1940, 1960, 1980, 2000, 2020].map(t => [t, yr(t)]);
      eras = [[-1300, 500, "Antiquity"], [500, 1450, "Middle Ages"], [1450, 1700, "Renaissance"], [1700, 1800, "Enlightenment"], [1800, 1900, "The 19th century"], [1900, 1945, "Modernism and the wars"], [1945, 2000, "Post-war"], [2000, 2030, "This century"]];
    }
    let end = 0;
    const placed = bs.map(b => { const w = Math.max(16, covers.dims(b).t * 0.8), x = Math.max(X(when(b)), end + 1); end = x + w; return { b, x, w }; });
    const W = Math.max(fin ? 0 : 3720, end + 120);
    el.innerHTML = bs.length ? `<div class="river" tabindex="0" aria-label="Timeline, scroll sideways"><div class="rv" style="width:${W}px">
      ${eras.map(([a, b, l], i) => `<div class="era${i % 2 ? " alt" : ""}" style="left:${X(a)}px;width:${Math.max(0, X(b) - X(a))}px"><span title="${esc(l)}">${esc(l)}</span></div>`).join("")}
      ${ticks.map(([t, l]) => `<div class="tick" style="left:${X(t)}px"><span>${esc(l)}</span></div>`).join("")}
      ${placed.map(({ b, x, w }) => `<button type="button" class="tspine s-${b.status} ${covers.codes.era(b) ? "e-" + covers.codes.era(b) : ""} ${covers.codes.ownClass(b)}" data-book="${esc(b.id)}" style="left:${x}px;${covers.paint(b)};width:${w}px;height:${Math.round(covers.dims(b).h * 0.9)}px" aria-label="${esc(b.title)}, ${esc(fin ? r.fin(b) : yr(covers.yearOf(b)))}${ownedSay(b)}"><span>${esc(String(b.title).split(":")[0])}</span>${covers.codes.marks(b)}</button>`).join("")}
    </div></div>${r.items.length > bs.length ? `<p class="hint">${r.items.length - bs.length} of these books have no ${fin ? "finish date" : "year"} and aren't on the timeline.</p>` : ""}`
      : `<p class="empty">None of these books has a ${fin ? "finish date" : "year written"} yet.</p>`;
    const river = el.querySelector(".river"); if (!river) return;
    const key = fin ? "tf" : "tw";
    river.scrollLeft = ui[key] ?? (fin ? 1e6 : X(+(covers.yearOf(bs[Math.floor(bs.length * .6)]) ?? 1950)) - river.clientWidth / 2);
    river.addEventListener("scroll", () => { ui[key] = river.scrollLeft; }, { passive: true });
    river.addEventListener("wheel", e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { river.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    let drag = null;
    river.addEventListener("pointerdown", e => { if (e.pointerType === "mouse" && !e.target.closest("button")) { drag = { x: e.clientX, s: river.scrollLeft }; river.setPointerCapture(e.pointerId); } });
    river.addEventListener("pointermove", e => { if (drag) river.scrollLeft = drag.s - (e.clientX - drag.x); });
    river.addEventListener("pointerup", () => { drag = null; });
    river.addEventListener("keydown", e => { if (e.key === "ArrowRight") river.scrollLeft += 240; if (e.key === "ArrowLeft") river.scrollLeft -= 240; });
  }

  function bindTalk(el, st) {
    if (stageEl === el) return;
    stageEl = el;
    const ok = () => ["shelf", "time", "sky"].includes(el.dataset.view);
    el.addEventListener("pointerover", e => { const b = e.target.closest("[data-book]"); if (b && ok() && e.pointerType === "mouse") showTalk(b); });
    el.addEventListener("pointerout", e => { const b = e.target.closest("[data-book]"); if (b && !b.contains(e.relatedTarget)) hideTalk(); });
    el.addEventListener("focusin", e => { const b = e.target.closest("[data-book]"); if (b && ok() && b.matches(":focus-visible")) showTalk(b); });
    el.addEventListener("focusout", hideTalk);
  }

  function highlight(ids) {
    if (!stageEl) return;
    const set = ids ? new Set(ids) : null;
    stageEl.classList.toggle("keying", !!set);
    stageEl.querySelectorAll("[data-book]").forEach(x => x.classList.toggle("hl", !!set && set.has(x.dataset.book)));
  }

  function render(el, r, st, ui) {
    peek.classList.remove("on"); hideTalk();
    items = new Map(r.items.map(b => [b.id, b]));
    bindTalk(el, st);
    el.classList.remove("keying");
    el.onpointermove = el.onpointerout = el.onpointerleave = null;
    last = [el, r, st, ui];
    // the first view is each room's own way of showing the books
    const room = layoutOf(st);
    el.dataset.view = room;
    if (!r.total) { el.innerHTML = ""; return; }
    // tucked shelves (arrange.js marks them) keep their heading or divider but lend no books to the bookcase, covers or
    // index; the other rooms have no dividers to take them out again, so they show them
    if (!["shelf", "covers", "index"].includes(room)) r = { ...r, groups: r.groups.map(({ tucked, foldable, ...g }) => g) };
    else r = { ...r, groups: r.groups.map(g => (g.tucked ? { ...g, books: [] } : g)) };
    ({ shelf: shelfView, covers: coversView, index: indexView, time: timeView, stack: rooms.stack, sky: rooms.sky, drawers: rooms.drawers }[room] || shelfView)(el, r, st, ui);
  }
  return { render, highlight, find: id => (stageEl || caseEl).querySelector(`[data-book="${CSS.escape(id)}"]`), spotlight: (ids, id) => shelf.spotlight(ids, id) };
}
