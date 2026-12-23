// Room views: the signature layout of each room other than the library.
// Interface: createRoomViews({ covers, rerender }) -> { stack(el, r, st, ui), sky(el, r, st, ui), drawers(el, r, st, ui) }
//   stack    the bedside pile: every book a full-width band, title set huge, the pile's edge as ragged as real books
//   sky      the reading sky: each group a constellation, each book a star (size = pages, light = how far you got with it),
//            series joined by lines; drag to pan, scroll or +/− to zoom
//   drawers  the card catalogue: a cabinet with a drawer per group; the open drawer's cards stand in a tray you flip through
// Every book element carries data-book, so the key's highlighting, the hover card and opening a book work as elsewhere.
// rerender() asks for the same view again (used when a drawer opens).
import { STATUS, finishedOn, fmtFinished, ownedLine } from "./library.js?v=5e53f0be07";
import { estimate } from "./defer.js?v=5e53f0be07";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hash = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const yr = y => (y == null || y === "" ? "" : +y < 0 ? Math.abs(+y) + " BCE" : String(y));
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const CAP = 96;
const groupsOf = r => r.groups.map(g => ({ ...g, label: g.label || "Every book" }));

export function createRoomViews({ covers, rerender }) {
  // ---------- stack ----------
  // a band's cover shows only on hover or focus, so it's drawn then (as on the shelf: shelf.js face())
  let piled = new Map(), pileEl = null;
  const drawCover = e => {
    const x = e.target.closest?.(".band"), box = x?.querySelector(".bcov"), b = x && piled.get(x.dataset.book);
    if (box && b && !box.firstChild) box.innerHTML = covers.front(b);
  };
  function stack(el, r, st, ui) {
    piled = new Map(r.items.map(b => [b.id, b]));
    if (pileEl !== el) { pileEl = el; for (const ev of ["pointerover", "focusin"]) el.addEventListener(ev, drawCover); }
    const band = (b, i) => {
      const { h, t } = covers.dims(b), hs = hash(b.id), era = covers.codes.era(b);
      const w = Math.round(58 + ((h - 118) / 58) * 36), off = (hs % 9) - 4, title = String(b.title).split(":")[0];
      return `<button type="button" class="band s-${b.status}${b.series && b.seriesIndex ? "" : " no-n"}${era ? " e-" + era : ""}${covers.codes.digitalOnly(b) ? " m-digital" : ""}" data-book="${esc(b.id)}"
        style="${covers.paint(b)};--bw:${w}%;--bo:${off * 0.6}%;--bh:${Math.round(t * 1.1 + 22)}px;--rot:${((hs >> 3) % 5 - 2) * 0.18}deg;--i:${i}"
        aria-label="${esc(b.title)} by ${esc(b.author || "unknown")}, ${STATUS[b.status]}">
        ${b.series && b.seriesIndex ? `<span class="bno">${esc(b.seriesIndex)}</span>` : ""}
        <span class="bt">${esc(title)}</span>
        <span class="ba">${esc(b.author || "")}</span>
        <span class="bm">${b.rating ? `<i class="bstars" style="--n:${Math.round(b.rating)}"></i>` : ""}${b.status === "to-read" ? `<i class="bnext">next</i>` : ""}<span class="by">${esc(yr(covers.yearOf(b)))}</span></span>
        <span class="bcov" aria-hidden="true"></span></button>`;
    };
    const capped = g => (ui.open.includes(g.label) ? g.books : g.books.slice(0, CAP));
    el.innerHTML = groupsOf(r).map(g => `<section class="sgroup">
        ${r.groups.length > 1 || r.groups[0].label ? `<h3 class="sgh"><span>${esc(g.label)}</span><small>${g.books.length}</small></h3>` : ""}
        <div class="pile2">${capped(g).map(band).join("")}</div>
        ${g.books.length > CAP && !ui.open.includes(g.label) ? `<button type="button" class="more" data-more="${esc(g.label)}">Show all ${g.books.length}</button>` : ""}</section>`).join("");
    estimate(el, ".sgroup", ".band");   // off-screen piles skip layout (defer.js)
  }

  // ---------- sky ----------
  function sky(el, r, st, ui) {
    const gs = groupsOf(r);
    const GA = 2.399963, STEP = 12;
    const rc = g => 30 + Math.sqrt(g.books.length) * STEP;
    const maxR = Math.max(...gs.map(rc));
    const centres = gs.map((g, i) => {
      if (gs.length === 1) return [0, 0];
      const d = (maxR * 1.95) * Math.sqrt(i + 0.35), a = i * GA + 0.6;
      return [Math.cos(a) * d, Math.sin(a) * d * 0.72];
    });
    const pos = new Map();
    let stars = "", labels = "", nebulae = "";
    gs.forEach((g, gi) => {
      const [cx, cy] = centres[gi];
      nebulae += `<circle class="neb" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(rc(g) * 1.15).toFixed(1)}" style="${covers.paint(g.books[0])}"/>`;
      labels += `<text class="cname" x="${cx.toFixed(1)}" y="${(cy - rc(g) - 16).toFixed(1)}" text-anchor="middle">${esc(g.label)}<tspan class="ccount" dx="8">${g.books.length}</tspan></text>`;
      g.books.forEach((b, i) => {
        const a = i * GA, d = STEP * Math.sqrt(i + 0.5);
        const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
        pos.set(b.id, [x, y]);
        const p = covers.pagesOf(b) || 300, R = Math.min(6.5, 1.3 + p / 230);
        stars += `<g class="star s-${b.status}${b.rating === 5 ? " five" : ""}${covers.codes.digitalOnly(b) ? " m-digital" : ""}" data-book="${esc(b.id)}" tabindex="0" role="button" aria-label="${esc(b.title)} by ${esc(b.author || "unknown")}, ${STATUS[b.status]}" style="${covers.paint(b)};--d:${(gi * 90 + i * 6) % 1600}ms">
          <circle class="halo" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(R * 3.2).toFixed(1)}"/>
          ${b.rating === 5 ? `<path class="spark" d="M${x.toFixed(1)} ${(y - R * 4).toFixed(1)}V${(y + R * 4).toFixed(1)}M${(x - R * 4).toFixed(1)} ${y.toFixed(1)}H${(x + R * 4).toFixed(1)}"/>` : ""}
          <circle class="core" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${R.toFixed(1)}"/></g>`;
      });
    });
    // series: a line through the books in order
    const ser = new Map();
    for (const b of r.items) if (b.series && pos.has(b.id)) { if (!ser.has(b.series)) ser.set(b.series, []); ser.get(b.series).push(b); }
    let lines = "";
    for (const [, bs] of ser) {
      if (bs.length < 2) continue;
      bs.sort((a, b) => (parseFloat(a.seriesIndex) || 0) - (parseFloat(b.seriesIndex) || 0));
      lines += `<polyline class="sline" points="${bs.map(b => pos.get(b.id).map(n => n.toFixed(1)).join(",")).join(" ")}"/>`;
    }
    // the view box that holds everything, plus a dusting of background stars
    const xs = [...pos.values()].map(p => p[0]), ys = [...pos.values()].map(p => p[1]);
    const pad = 80, x0 = Math.min(...xs, ...centres.map(c => c[0] - maxR)) - pad, x1 = Math.max(...xs, ...centres.map(c => c[0] + maxR)) + pad;
    const y0 = Math.min(...ys, ...centres.map(c => c[1] - maxR)) - pad - 30, y1 = Math.max(...ys) + pad;
    const fit = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    let dust = "";
    for (let i = 0; i < 420; i++) { const h = hash("d" + i); dust += `<circle cx="${(x0 + (h % 10000) / 10000 * fit.w).toFixed(0)}" cy="${(y0 + ((h >> 7) % 10000) / 10000 * fit.h).toFixed(0)}" r="${(0.4 + (h % 7) / 10).toFixed(1)}"/>`; }
    const key = st.s + "|" + st.g + "|" + gs.length;
    if (!ui.sky || ui.sky.key !== key) ui.sky = { key, ...fit };
    el.innerHTML = `<div class="skybox" data-noflip>
      <svg class="skymap" viewBox="${ui.sky.x} ${ui.sky.y} ${ui.sky.w} ${ui.sky.h}" aria-label="Star map of these books. Drag to move, scroll to zoom.">
        <g class="dust">${dust}</g><g class="nebs">${nebulae}</g><g class="slines">${lines}</g><g class="stars">${stars}</g><g class="cnames">${labels}</g></svg>
      <div class="skytools"><button type="button" data-z="in" aria-label="Zoom in">+</button><button type="button" data-z="out" aria-label="Zoom out">−</button><button type="button" data-z="fit">Whole sky</button></div>
      <p class="skyhint">Bigger stars are longer books. Brightest: read. Pulsing: reading now. Faint: wishlist. Lines join a series.</p></div>`;
    const svg = el.querySelector("svg");
    const setVB = v => { Object.assign(ui.sky, v); svg.setAttribute("viewBox", `${ui.sky.x} ${ui.sky.y} ${ui.sky.w} ${ui.sky.h}`); };
    const zoom = (k, cx = 0.5, cy = 0.5) => {
      const w = Math.max(fit.w * 0.08, Math.min(fit.w * 1.6, ui.sky.w * k)), h = w * (ui.sky.h / ui.sky.w);
      setVB({ x: ui.sky.x + (ui.sky.w - w) * cx, y: ui.sky.y + (ui.sky.h - h) * cy, w, h });
    };
    el.querySelector(".skytools").onclick = e => {
      const z = e.target.closest("[data-z]")?.dataset.z; if (!z) return;
      z === "fit" ? setVB({ ...fit }) : zoom(z === "in" ? 0.7 : 1.45);
    };
    svg.addEventListener("wheel", e => {
      e.preventDefault();
      const b = svg.getBoundingClientRect();
      zoom(e.deltaY > 0 ? 1.15 : 0.87, (e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height);
    }, { passive: false });
    let drag = null;
    svg.addEventListener("pointerdown", e => { drag = { x: e.clientX, y: e.clientY, vx: ui.sky.x, vy: ui.sky.y, moved: false }; });
    svg.addEventListener("pointermove", e => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      if (!drag.moved) { drag.moved = true; svg.setPointerCapture(e.pointerId); svg.classList.add("panning"); }
      const k = ui.sky.w / svg.getBoundingClientRect().width;
      setVB({ x: drag.vx - dx * k, y: drag.vy - dy * k });
    });
    const end = () => { if (drag?.moved) { svg.classList.remove("panning"); svg.dataset.dragged = "1"; setTimeout(() => delete svg.dataset.dragged, 0); } drag = null; };
    svg.addEventListener("pointerup", end); svg.addEventListener("pointercancel", end);
    svg.addEventListener("click", e => { if (svg.dataset.dragged) e.stopPropagation(); }, true);
    svg.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") { const s = e.target.closest(".star"); if (s) { e.preventDefault(); s.dispatchEvent(new MouseEvent("click", { bubbles: true })); } }
      if (e.key === "+" || e.key === "=") zoom(0.75);
      if (e.key === "-") zoom(1.35);
    });
    if (!calm()) { svg.classList.add("lighting"); setTimeout(() => svg.classList.remove("lighting"), 2600); }
  }

  // ---------- drawers ----------
  const callNo = b => esc(`${String(b.category || "Other").split(/[\s&]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase()} ${String(b.author || "Anon").split(" ").pop().slice(0, 3).toUpperCase()}${b.seriesIndex ? " " + b.seriesIndex : ""}`);
  const stamp = b => b.status === "read" ? `Read${finishedOn(b) ? " " + fmtFinished(finishedOn(b), "plain") : ""}` : b.status === "reading" ? `Reading, p. ${b.currentPage || 0}` : b.status === "to-read" ? (b.putDown ? `Put down, p. ${b.putDown.page}` : "Up next") : b.status === "recommended" ? "Wishlist" : "Set aside";
  function drawers(el, r, st, ui) {
    const gs = groupsOf(r);
    let open = gs.find(g => g.label === ui.drawer) || gs[0];
    ui.drawer = open.label;
    const bs = open.books.slice(0, 200);
    const at = Math.max(0, Math.min(bs.length - 1, ui.at?.[open.label] || 0));
    const letters = g => { const a = g.books.map(b => (String(b.author || "?").split(" ").pop()[0] || "?").toUpperCase()).sort(); return a[0] === a[a.length - 1] ? a[0] : `${a[0]} to ${a[a.length - 1]}`; };
    el.innerHTML = `<div class="cabinet" role="group" aria-label="Drawers">${gs.map(g => `<button type="button" class="drawer${g === open ? " open" : ""}" data-drawer="${esc(g.label)}" aria-pressed="${g === open}" style="${covers.paint(g.books[0])}">
        <span class="holder"><b>${esc(g.label)}</b><small>${esc(letters(g))}</small></span><i class="pull"></i><span class="dn">${g.books.length} card${g.books.length === 1 ? "" : "s"}</span></button>`).join("")}</div>
      <section class="tray" tabindex="0" aria-label="Cards in ${esc(open.label)}. Scroll or use the arrow keys to flip through them; Enter opens the front card.">
        <header class="trayh"><h3>${esc(open.label)}</h3><p>Card <b class="ci">${at + 1}</b> of ${bs.length}. Scroll or use the arrow keys to flip.</p></header>
        <div class="deck2" data-noflip>${bs.map((b, i) => `<button type="button" class="card4 s-${b.status}" data-book="${esc(b.id)}" style="${covers.paint(b)};--i:${i}" aria-label="${esc(b.title)} by ${esc(b.author || "unknown")}">
          <span class="ctab"><span class="cno">${callNo(b)}</span><span class="ctt">${esc(String(b.title).split(":")[0])}</span></span>
          <span class="cbody"><span class="cl">${esc(b.author || "Anonymous")}</span><span class="cl ctitle">${esc(b.title)}</span>
            <span class="cl">${[yr(covers.yearOf(b)) && yr(covers.yearOf(b)) + ".", covers.pagesOf(b) ? covers.pagesOf(b) + " p." : ""].filter(Boolean).join(" ")}</span>
            <span class="cl">${b.series ? `Series: ${esc(b.series)}${b.seriesIndex ? ", no. " + esc(b.seriesIndex) : ""}.` : ""}</span>
            <span class="cl">${b.rating ? `Stars: ${+(+b.rating).toFixed(2)} of 5.` : ""}${b.favorite ? "  Favourite." : ""}${ownedLine(b) ? `${b.rating || b.favorite ? "  " : ""}Owned: ${esc(ownedLine(b))}.` : ""}</span>
            <span class="cl cthought">${b.thoughts ? esc(String(b.thoughts).slice(0, 110)) + (String(b.thoughts).length > 110 ? "…" : "") : ""}</span></span>
          <i class="cstamp">${esc(stamp(b))}</i><i class="chole"></i></button>`).join("")}</div></section>`;
    const deck = el.querySelector(".deck2"), cards = [...deck.children], ci = el.querySelector(".ci"), tray = el.querySelector(".tray");
    let cur = at;
    const show = (n, focus) => {
      cur = Math.max(0, Math.min(cards.length - 1, n));
      (ui.at ||= {})[open.label] = cur;
      cards.forEach((c, i) => {
        const k = i - cur;
        c.style.setProperty("--k", k);
        c.classList.toggle("past", k < 0); c.classList.toggle("front", k === 0); c.classList.toggle("far", k > 9);
        c.classList.toggle("offdeck", k < -2 || k > 11); // well out of sight: not drawn at all, so flipping stays smooth in a big drawer
        if (k) c.setAttribute("data-noopen", ""); else c.removeAttribute("data-noopen");
        c.tabIndex = k === 0 ? 0 : -1;
      });
      ci.textContent = cur + 1;
      if (focus) cards[cur]?.focus({ preventScroll: true });
    };
    show(cur);
    // a mouse wheel notch is one card; a trackpad's many small scrolls add up, a card per 60 px, at most one card every 70 ms
    let wheelT = 0, pending = 0;
    tray.addEventListener("wheel", e => {
      e.preventDefault();
      const px = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
      if (Math.sign(px) !== Math.sign(pending)) pending = 0;
      pending += px;
      const now = performance.now();
      if (Math.abs(pending) < 60 || now - wheelT < 70) return;
      wheelT = now; show(cur + Math.sign(pending)); pending = 0;
    }, { passive: false });
    tray.addEventListener("keydown", e => {
      const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, PageDown: 10, PageUp: -10 }[e.key];
      if (d) { e.preventDefault(); show(cur + d, true); }
      if (e.key === "Home") { e.preventDefault(); show(0, true); }
      if (e.key === "End") { e.preventDefault(); show(cards.length - 1, true); }
    });
    deck.addEventListener("click", e => { const c = e.target.closest(".card4"); if (c && !c.classList.contains("front")) show(cards.indexOf(c), true); });
    el.querySelector(".cabinet").addEventListener("click", e => {
      const d = e.target.closest("[data-drawer]"); if (!d || d.dataset.drawer === ui.drawer) return;
      ui.drawer = d.dataset.drawer; rerender();
      el.querySelector(".tray")?.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
    });
  }

  return { stack, sky, drawers };
}
