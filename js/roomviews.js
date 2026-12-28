// Room views: the signature layout of each room other than the library (redrawn 24 Dec 2026 from reports/Immersive book room design.md).
// Interface: createRoomViews({ covers, rerender }) -> { stack(el, r, st, ui), sky(el, r, st, ui), drawers(el, r, st, ui) }
//   stack    piles of books lying flat, about a dozen to a pile, the first of the sort on top; a book is as long as it's tall and
//            as thick as its pages; the words a series shares are small, so the ones that tell its books apart can be read
//   sky      a star chart: each group a constellation in its own part of the sky, each book a star (size = pages, light = how far
//            you got with it). Names keep their size on screen; the closer you look, the more titles appear
//   drawers  the card catalogue: a cabinet with a drawer per group; the open drawer's cards stand right under it, with guide cards
//            for the letters, years... of the sort, and buttons, arrow keys or a swipe to flip through them
// Every book element carries data-book, so the key's highlighting, the hover card and opening a book work as elsewhere.
// rerender() asks for the same view again (used when a drawer opens). Where things go: roomlayout.js.
import { STATUS, finishedOn, fmtFinished, ownedLine, ownedSay, ownKind } from "./library.js?v=e641803c3d";
import { estimate } from "./defer.js?v=e641803c3d";
import { sortOf } from "./query.js?v=e641803c3d";
import { splitTitle, piles, inverted, guides, wrap, treemap, scatter, figure, labels, random } from "./roomlayout.js?v=e641803c3d";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hash = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const yr = y => (y == null || y === "" ? "" : +y < 0 ? Math.abs(+y) + " BCE" : String(y));
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const f1 = n => n.toFixed(1);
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
    const arriving = !el.querySelector(".pile2");
    piled = new Map(r.items.map(b => [b.id, b]));
    if (pileEl !== el) { pileEl = el; for (const ev of ["pointerover", "focusin"]) el.addEventListener(ev, drawCover); }
    const band = (b, i) => {
      const { h, t } = covers.dims(b), hs = hash(b.id), era = covers.codes.era(b), pages = covers.pagesOf(b);
      const { lead, rest } = splitTitle(b.title, b.series), author = String(b.author || "");
      const w = Math.max(64, Math.min(100, Math.round(66 + ((h - 118) / 58) * 34)));
      const far = b.status === "reading" && pages ? Math.max(6, Math.min(94, Math.round((b.currentPage || 0) / pages * 100))) : null; // the ribbon lies where you stopped
      return `<button type="button" class="band s-${b.status}${b.series && b.seriesIndex ? "" : " no-n"}${era ? " e-" + era : ""} ${covers.codes.ownClass(b)}" data-book="${esc(b.id)}"
        style="${covers.paint(b)};--bw:${w}%;--bo:${hs % 11}px;--bh:${Math.round(t * 1.1 + 22)}px;--rot:${((hs >> 3) % 5 - 2) * 0.09}deg;--i:${i};--tl:${rest.length + 2};--ll:${lead.length};--al:${Math.min(22, author.length)}"
        aria-label="${esc(b.title)} by ${esc(b.author || "unknown")}, ${STATUS[b.status]}${ownedSay(b)}">
        ${b.series && b.seriesIndex ? `<span class="bno">${esc(b.seriesIndex)}</span>` : ""}
        <span class="bt">${lead ? `<small>${esc(lead)}</small> ` : ""}<span>${esc(rest)}</span></span>
        <span class="ba">${esc(author)}</span>
        <span class="bm">${b.rating ? `<i class="bstars" style="--n:${Math.round(b.rating)}"></i>` : ""}${b.status === "to-read" || b.status === "dropped" ? `<i class="bnext">${b.status === "dropped" ? "dropped" : "next"}</i>` : ""}<span class="by">${far != null ? `p. ${b.currentPage || 0}` : esc(yr(covers.yearOf(b)))}</span></span>
        ${far != null ? `<i class="bmk" style="--at:${far / 100}"></i>` : ""}<span class="bcov" aria-hidden="true"></span></button>`;
    };
    const capped = g => (ui.open.includes(g.label) ? g.books : g.books.slice(0, CAP));
    el.innerHTML = groupsOf(r).map(g => `<section class="sgroup">
        ${r.groups.length > 1 || r.groups[0].label ? `<h3 class="sgh"><span>${esc(g.label)}</span><small>${g.books.length}</small></h3>` : ""}
        ${piles(capped(g)).map(p => `<div class="pile2">${p.map(band).join("")}</div>`).join("")}
        ${g.books.length > CAP && !ui.open.includes(g.label) ? `<button type="button" class="more" data-more="${esc(g.label)}">Show all ${g.books.length}</button>` : ""}</section>`).join("");
    if (arriving) el.querySelector(".sgroup")?.classList.add("arriving");
    estimate(el, ".sgroup", ".band");   // off-screen piles skip layout (defer.js)
  }

  // ---------- sky ----------
  const starR = p => Math.max(2.3, Math.min(6.6, 1.7 + (p || 300) / 180)); // in pixels, with the whole sky in view
  // the copies you own, round a star: a moon for a print copy, a ring (like Saturn's) for a digital one, both for both. Not a hollow star: that's the wishlist.
  const orbit = (own, x, y, R) => (own === "ebook" || own === "audio" || own === "both" ? `<ellipse class="orb" cx="${x}" cy="${y}" rx="${f1(R + 5)}" ry="${f1((R + 5) * .34)}" transform="rotate(-24 ${x} ${y})"/>` : "")
    + (own === "print" || own === "both" ? `<circle class="moon" cx="${f1(x + R * .75 + 3)}" cy="${f1(y - R * .75 - 3)}" r="1.9"/>` : "");
  let seen = null; // watches the box: another size means another sky
  function sky(el, r, st, ui) {
    const gs = groupsOf(r), arriving = !el.querySelector(".skymap");
    el.innerHTML = `<div class="skybox" data-noflip><svg class="skymap" aria-label="Star map of these books. Pick a constellation to look closer. The Index layout lists the same books."></svg>
        <div class="skytools"><button type="button" data-z="in" aria-label="Zoom in">+</button><button type="button" data-z="out" aria-label="Zoom out">−</button><button type="button" data-z="fit">Whole sky</button></div></div>
      <ul class="skykey"><li><svg width="58" height="18" aria-hidden="true">${[150, 450, 900].map((p, i) => `<circle cx="${[8, 24, 46][i]}" cy="9" r="${starR(p)}"/>`).join("")}</svg>150, 450 and 900 pages</li>
        <li><svg width="18" height="18" aria-hidden="true"><path d="M9 1V17M1 9H17"/><circle cx="9" cy="9" r="3.4"/></svg>Five stars</li>
        <li><svg width="18" height="18" aria-hidden="true"><circle class="glow" cx="9" cy="9" r="8"/><circle cx="9" cy="9" r="3.4"/></svg>Reading now</li>
        <li><svg width="18" height="18" aria-hidden="true"><circle class="ring" cx="9" cy="9" r="3.6"/></svg>Wishlist</li>
        ${[["print", "In print"], ["ebook", "Digital"]].map(([k, l]) => (r.items.some(b => ownKind(b) === k || ownKind(b) === "both" || (k === "ebook" && ownKind(b) === "audio")) ? `<li><svg width="22" height="18" aria-hidden="true"><circle cx="11" cy="9" r="3.4"/>${orbit(k, 11, 9, 3.4)}</svg>${l}</li>` : "")).join("")}
        <li><svg width="30" height="18" aria-hidden="true"><path class="skser" d="M1 9H29"/></svg>A series</li>${gs.length > 1 ? `<li class="skhint">${matchMedia("(pointer:coarse)").matches ? "Tap a constellation to look closer, or pinch." : "Pick a constellation to look closer, or hold Ctrl and scroll."}</li>` : ""}</ul>`;
    const box = el.querySelector(".skybox"), svg = el.querySelector(".skymap"), W = Math.round(box.clientWidth) || 1000, H = Math.round(box.clientHeight) || 660, small = W < 600;
    const total = r.items.length, cells = treemap(gs.map(g => g.books.length + Math.max(small ? 7 : 5, total * (small ? .06 : .035))), W - 20, H - 20).map(c => ({ ...c, x: c.x + 10, y: c.y + 10 }));
    const NAME = small ? 14 : 18, NW = small ? 7.2 : 9.2, LINE = NAME * 1.12;
    const pos = new Map(), info = [], names = [];
    let stars = "", figures = "", bounds = "", fields = "", glow = "", hues = "";
    gs.forEach((g, gi) => {
      const c = cells[gi], lines = wrap(g.label, Math.max(8, Math.floor((c.w - 16) / NW))), top = lines.length * LINE + 12;
      const text = lines.map((l, i) => `<tspan x="0" y="${f1((i + 1) * LINE)}">${esc(l)}${i === lines.length - 1 ? `<tspan class="ccount" dx="6">${g.books.length}</tspan>` : ""}</tspan>`).join("");
      names.push({ x: c.x + c.w / 2, y: c.y + 4, w: Math.max(...lines.map(l => l.length)) * NW + 26, h: top, text, label: g.label, n: g.books.length });
      // a book's place depends on the book and its company, not on the sort: series first, in order, so they make a path
      const bs = [...g.books].sort((a, b) => (a.series ? 0 : 1) - (b.series ? 0 : 1) || String(a.series || "").localeCompare(String(b.series || "")) || (parseFloat(a.seriesIndex) || 0) - (parseFloat(b.seriesIndex) || 0) || String(a.title).localeCompare(String(b.title)));
      const m = small ? 10 : 18, { pts, gap } = scatter(bs.length, { x: c.x + m, y: c.y + top, w: Math.max(20, c.w - 2 * m), h: Math.max(20, c.h - top - m * .6) }, hash(g.label));
      c.gap = gap;
      const bright = bs.map((b, i) => i).sort((a, b) => (bs[b].rating || 0) - (bs[a].rating || 0) || (covers.pagesOf(bs[b]) || 0) - (covers.pagesOf(bs[a]) || 0)).slice(0, 9).map(i => pts[i]);
      figures += figure(bright).map(([i, j]) => { const [a, b] = [bright[i], bright[j]], d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, k = Math.min(.3, 8 / d); // a chart's lines stop short of the stars
        return `M${f1(a[0] + (b[0] - a[0]) * k)} ${f1(a[1] + (b[1] - a[1]) * k)}L${f1(b[0] - (b[0] - a[0]) * k)} ${f1(b[1] - (b[1] - a[1]) * k)}`; }).join("");
      fields += `<rect class="cfield" data-cell="${gi}" x="${f1(c.x)}" y="${f1(c.y)}" width="${f1(c.w)}" height="${f1(c.h)}"/>`;
      if (gs.length > 1) bounds += `M${f1(c.x)} ${f1(c.y)}h${f1(c.w)}v${f1(c.h)}`;
      glow += `<ellipse cx="${f1(c.x + c.w / 2)}" cy="${f1(c.y + top + (c.h - top) / 2)}" rx="${f1(c.w * .55)}" ry="${f1((c.h - top) * .6)}" fill="url(#nb${gi})"/>`;
      hues += `<radialGradient id="nb${gi}" style="${covers.paint(g.books[0])}"><stop offset="0" style="stop-color:var(--cap);stop-opacity:.34"/><stop offset="1" style="stop-color:var(--cap);stop-opacity:0"/></radialGradient>`;
      bs.forEach((b, i) => {
        const [x, y] = pts[i], R = starR(covers.pagesOf(b)); pos.set(b.id, [x, y]);
        info.push({ b, x, y, R, gi, want: (b.status === "reading" ? 9e6 : 0) + (b.favorite ? 2e6 : 0) + (b.rating || 0) * 1e5 + (covers.pagesOf(b) || 0) });
        stars += `<g class="star s-${b.status}${b.rating === 5 ? " five" : ""} ${covers.codes.ownClass(b)}" data-book="${esc(b.id)}" data-cue="" data-cell="${gi}" tabindex="0" role="button" aria-label="${esc(b.title)} by ${esc(b.author || "unknown")}, ${STATUS[b.status]}${ownedSay(b)}" transform="translate(${f1(x)} ${f1(y)})" style="${covers.paint(b)};--d:${(gi * 70 + i * 6) % 1300}ms"><g class="sg">
          <circle class="hit" r="${f1(Math.max(R + 2, Math.min(20, gap / 2)))}"/><circle class="halo" r="${f1(R * 2.4)}"/>${b.rating === 5 ? `<path class="spark" d="M0 ${f1(-R * 2.7)}V${f1(R * 2.7)}M${f1(-R * 2.7)} 0H${f1(R * 2.7)}"/>` : ""}<circle class="core" r="${f1(R)}"/>${orbit(ownKind(b), 0, 0, R)}</g></g>`;
      });
    });
    info.sort((a, b) => b.want - a.want);
    const ser = new Map();
    for (const { b } of info) if (b.series) { if (!ser.has(b.series)) ser.set(b.series, []); ser.get(b.series).push(b); }
    let runs = "";
    for (const bs of ser.values()) if (bs.length > 1) runs += `<polyline class="sline" points="${bs.sort((a, b) => (parseFloat(a.seriesIndex) || 0) - (parseFloat(b.seriesIndex) || 0)).map(b => pos.get(b.id).map(f1).join(",")).join(" ")}"/>`;
    // the chart itself: circles and hours around a pole above the box, and a milky way of faint dust across it
    const rnd = random(11), px = W * .5, py = -H * .35;
    const grid = [.55, .85, 1.15, 1.45].map(k => `<circle cx="${f1(px)}" cy="${f1(py)}" r="${f1(H * k)}"/>`).join("") + Array.from({ length: 13 }, (_, i) => { const a = Math.PI * (i + .5) / 13, L = (W + H) * 1.2; return `<path d="M${f1(px + Math.cos(a) * H * .4)} ${f1(py + Math.sin(a) * H * .4)}L${f1(px + Math.cos(a) * L)} ${f1(py + Math.sin(a) * L)}"/>`; }).join("");
    let dust = "";
    for (let i = 0; i < Math.min(520, W * H / 900); i++) { const t = rnd(), way = i % 3 > 0, x = t * W, y = way ? H * (.82 - .62 * t) + (rnd() + rnd() + rnd() - 1.5) * H * .3 : rnd() * H; dust += `M${f1(x)} ${f1(y)}h.01`; }
    svg.innerHTML = `<defs>${hues}</defs>
      <g class="grat">${grid}</g><path class="dust" d="${dust}"/><g class="nebs">${glow}</g><path class="cbound" d="${bounds}"/>${fields}
      <path class="cfig" d="${figures}"/><g class="slines">${runs}</g><g class="stars">${stars}</g><g class="titles" aria-hidden="true"></g>
      <g class="cnames">${names.map((n, i) => `<g class="cst" data-cell="${i}" tabindex="0" role="button" aria-label="Look closer at ${esc(n.label)}, ${n.n} book${n.n === 1 ? "" : "s"}" transform="translate(${f1(n.x)} ${f1(n.y)})"><g class="ug"><text class="cname" text-anchor="middle">${n.text}</text></g></g>`).join("")}</g>`;

    // ----- looking closer: ui.sky is the part of the sky in view, in the sky's own units (1 unit = 1 pixel with all of it in view) -----
    const key = [st.s, st.g, gs.map(g => g.label + g.books.length).join(), W, H].join("|"), fit = { x: 0, y: 0, w: W, h: H };
    if (!ui.sky || ui.sky.key !== key) ui.sky = { key, ...fit };
    const titles = svg.querySelector(".titles"), near = () => W / ui.sky.w; // how many times closer than the whole sky
    let anim = 0, settleT = 0;
    const look = v => {
      const w = Math.max(W / 14, Math.min(W, v.w)), h = w * H / W; // never further out than the whole sky, nor off its edge
      Object.assign(ui.sky, { w, h, x: Math.max(0, Math.min(W - w, v.x)), y: Math.max(0, Math.min(H - h, v.y)) });
      svg.setAttribute("viewBox", `${ui.sky.x} ${ui.sky.y} ${w} ${h}`);
      svg.style.setProperty("--u", w / W); svg.style.setProperty("--su", Math.pow(w / W, .6));
      const close = near() > 1.02; box.classList.toggle("close", close); el.querySelector('[data-z="fit"]').disabled = el.querySelector('[data-z="out"]').disabled = !close;
      clearTimeout(settleT); settleT = setTimeout(settle, 90);
    };
    // titles for the brightest stars that have room for one; with the whole sky in view only a few, and none on a phone
    const settle = () => {
      const k = near(), sx = x => (x - ui.sky.x) * k, sy = y => (y - ui.sky.y) * k, seenIn = new Map(), most = k > 1.3 ? 99 : small ? 0 : 3, grow = Math.pow(k, .4);
      const here = info.filter(s => { const x = sx(s.x), y = sy(s.y); return x > -5 && y > -5 && x < W + 5 && y < H + 5; }), want = [];
      for (const s of here) { const n = seenIn.get(s.gi) || 0; if (n >= most || want.length > 140) continue; seenIn.set(s.gi, n + 1); const { rest } = splitTitle(s.b.title, s.b.series), t = rest.length > 30 ? rest.slice(0, 28).trim() + "…" : rest; want.push({ t, x: sx(s.x), y: sy(s.y), r: s.R * grow, w: t.length * 6.7 + 6, h: 16 }); }
      const taken = [...names.map(n => [sx(n.x) - n.w / 2, sy(n.y), sx(n.x) + n.w / 2, sy(n.y) + n.h - 6]), ...here.map(s => { const q = s.R * grow + 1; return [sx(s.x) - q, sy(s.y) - q, sx(s.x) + q, sy(s.y) + q]; }), ...(k > 1.02 ? [small ? [W - 230, H - 62, W, H] : [W - 230, 0, W, 62]] : [])];
      titles.innerHTML = labels(want, taken, [W, H]).map(l => `<g transform="translate(${f1(ui.sky.x + l.x / k)} ${f1(ui.sky.y + (l.y + 12.5) / k)})"><g class="ug"><text>${esc(want[l.i].t)}</text></g></g>`).join("");
    };
    const glide = to => {
      cancelAnimationFrame(anim); if (calm()) return look(to);
      const from = { ...ui.sky }, t0 = performance.now(); titles.innerHTML = "";
      const step = t => { const p = Math.min(1, Math.max(0, (t - t0) / 420)), e = 1 - Math.pow(1 - p, 3); look({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, w: from.w + (to.w - from.w) * e }); if (p < 1) anim = requestAnimationFrame(step); };
      anim = requestAnimationFrame(step);
    };
    const closer = (k, cx = .5, cy = .5, soft) => { const w = Math.max(W / 14, Math.min(W, ui.sky.w * k)); (soft ? glide : look)({ w, x: ui.sky.x + (ui.sky.w - w) * cx, y: ui.sky.y + (ui.sky.h - w * H / W) * cy }); };
    const visit = i => { const c = cells[i], w = Math.max(c.w * 1.06, c.h * 1.06 * W / H); glide({ w, x: c.x + c.w / 2 - w / 2, y: c.y + c.h / 2 - w * H / W / 2 }); };
    look(ui.sky); settle();
    el.querySelector(".skytools").onclick = e => { const z = e.target.closest("[data-z]")?.dataset.z; if (z) z === "fit" ? glide(fit) : closer(z === "in" ? .6 : 1.7, .5, .5, true); };
    // the wheel scrolls the page past the whole sky; with Ctrl, or once you've looked closer, it zooms
    svg.addEventListener("wheel", e => {
      if (!e.ctrlKey && !e.metaKey && near() <= 1.02) return;
      e.preventDefault(); const b = svg.getBoundingClientRect(); cancelAnimationFrame(anim);
      closer(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * .0032), (e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height);
    }, { passive: false });
    // one finger or the mouse moves a closer look; two fingers zoom at any time; with the whole sky in view one finger scrolls the page
    const at = new Map(); let drag = null, pinch = null;
    const spread = () => { const [a, b] = [...at.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    svg.addEventListener("pointerdown", e => { at.set(e.pointerId, { x: e.clientX, y: e.clientY }); cancelAnimationFrame(anim); if (at.size === 2) { pinch = spread(); drag = { moved: true }; } else drag = { x: e.clientX, y: e.clientY, vx: ui.sky.x, vy: ui.sky.y, moved: false }; });
    svg.addEventListener("pointermove", e => {
      if (!drag || !at.has(e.pointerId)) return;
      at.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && at.size === 2) { const n = spread(), b = svg.getBoundingClientRect(); closer(pinch.d / n.d, (n.x - b.left) / b.width, (n.y - b.top) / b.height); pinch = n; return; }
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (drag.x == null || (!drag.moved && Math.hypot(dx, dy) < 5)) return;
      if (!drag.moved) { drag.moved = true; svg.setPointerCapture(e.pointerId); svg.classList.add("panning"); }
      if (near() > 1.02) look({ ...ui.sky, x: drag.vx - dx / near(), y: drag.vy - dy / near() });
    });
    const end = e => { at.delete(e.pointerId); if (at.size < 2) pinch = null; if (at.size) return; if (drag?.moved) { svg.classList.remove("panning"); svg.dataset.dragged = "1"; setTimeout(() => delete svg.dataset.dragged, 0); } drag = null; };
    svg.addEventListener("pointerup", end); svg.addEventListener("pointercancel", end);
    svg.addEventListener("click", e => {
      if (svg.dataset.dragged) return e.stopPropagation();
      const t = e.target.closest("[data-cell]"); if (!t) return;
      const star = t.classList.contains("star"), i = +t.dataset.cell;
      // where stars are too close together for a fingertip, a tap looks closer first
      if (star && !(matchMedia("(pointer:coarse)").matches && cells[i].gap * near() < 26 && near() < 8)) return;
      e.stopPropagation(); if (star || t.classList.contains("cst") || gs.length > 1) visit(i);
    }, true);
    svg.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") { const s = e.target.closest(".star,.cst"); if (s) { e.preventDefault(); s.dispatchEvent(new MouseEvent("click", { bubbles: true })); } }
      if (e.key === "+" || e.key === "=") closer(.7, .5, .5, true);
      if (e.key === "-") closer(1.45, .5, .5, true);
      if (e.key === "Escape" && near() > 1.02) { e.stopPropagation(); glide(fit); }
    });
    // a star reached with the Tab key comes into view
    svg.addEventListener("focusin", e => { const p = e.target.matches(":focus-visible") && pos.get(e.target.dataset?.book); if (p && (p[0] < ui.sky.x || p[1] < ui.sky.y || p[0] > ui.sky.x + ui.sky.w || p[1] > ui.sky.y + ui.sky.h)) look({ ...ui.sky, x: p[0] - ui.sky.w / 2, y: p[1] - ui.sky.h / 2 }); });
    if (arriving && !calm()) { svg.classList.add("lighting"); setTimeout(() => svg.classList.remove("lighting"), 2200); }
    seen?.disconnect();
    seen = new ResizeObserver(() => { if (!box.isConnected) return seen.disconnect(); if (box.clientWidth && Math.abs(box.clientWidth - W) > 24) { seen.disconnect(); rerender(); } });
    seen.observe(box);
  }

  // ---------- drawers ----------
  const callNo = b => esc(`${String(b.category || "Other").split(/[\s&]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase()} ${String(b.author || "Anon").split(" ").pop().slice(0, 3).toUpperCase()}${b.seriesIndex ? " " + b.seriesIndex : ""}`);
  const stamp = b => b.status === "read" ? `Read${finishedOn(b) ? " " + fmtFinished(finishedOn(b), "plain") : ""}` : b.status === "reading" ? `Reading, p. ${b.currentPage || 0}` : b.status === "to-read" ? (b.putDown ? `Put down, p. ${b.putDown.page}` : "Up next") : b.status === "dropped" ? `Dropped${b.dropped?.page ? `, p. ${b.dropped.page}` : ""}` : STATUS[b.status];
  const BACK = 6; // how many cards show behind the front one
  function card(b, i) {
    const year = yr(covers.yearOf(b)), pages = covers.pagesOf(b), who = inverted(b.author);
    const note = [b.rating ? `Stars: ${+(+b.rating).toFixed(2)} of 5.` : "", b.favorite ? "Favourite." : "", ownedLine(b) ? `Owned: ${ownedLine(b)}.` : ""].filter(Boolean).join("  ");
    const line = (cls, t) => (t ? `<span class="cl ${cls}">${esc(t)}</span>` : ""); // a blank line is left out, so what is known sits together
    return `<button type="button" class="card4 s-${b.status}" data-book="${esc(b.id)}" style="${covers.paint(b)};--i:${i}" aria-label="${esc(b.title)} by ${esc(b.author || "unknown")}${ownedSay(b)}">
      <span class="ctop"><span class="cno">${callNo(b)}</span><b>${esc(who)}</b><span class="ctt">${esc(splitTitle(b.title, b.series).rest)}</span></span>
      <span class="cbody">${line("ctitle", b.title)}${line("cin", [year && `${year}.`, pages && `${pages} p.`].filter(Boolean).join("  "))}${line("cin", b.series ? `(${b.series}${b.seriesIndex ? `, no. ${b.seriesIndex}` : ""})` : "")}${line("", note)}${line("cthought", b.thoughts ? String(b.thoughts).slice(0, 110) + (String(b.thoughts).length > 110 ? "…" : "") : "")}</span>
      <span class="ctrace"><span>1. <em>${esc(b.category || "Other")}</em></span><span>I. Title.</span>${b.series ? `<span>II. Series.</span>` : ""}</span>
      <i class="cstamp">${esc(stamp(b))}</i><i class="chole"></i></button>`;
  }
  function drawers(el, r, st, ui) {
    const gs = groupsOf(r), sort = sortOf(st).key, ctx = { year: b => covers.yearOf(b), pages: b => covers.pagesOf(b) };
    const open = gs.find(g => g.label === ui.drawer) || gs[0];
    ui.drawer = open.label;
    const bs = open.books.slice(0, 200), cut = open.books.length > bs.length;
    const at = Math.max(0, Math.min(bs.length - 1, ui.at?.[open.label] || 0));
    const range = g => { const m = guides(g.books, sort, ctx).filter(x => !/^No |^Standalone$/.test(x.label)); return !m.length || (sort !== "smart" && m.length === g.books.length && sort === "series") ? "" : m[0].label === m.at(-1).label ? m[0].label : `${m[0].label} to ${m.at(-1).label}`; };
    let marks = guides(bs, sort, ctx); if (marks.length < 2) marks = [];
    const step = Math.ceil(marks.length / 12); marks = marks.filter((_, i) => i % step === 0); // at most a dozen guide cards
    const tray = `<section class="tray" id="tray" tabindex="0" aria-label="Cards in ${esc(open.label)}. Use the arrow keys, the buttons or a swipe to flip through them; Enter opens the front card." style="${covers.paint(open.books[0])}">
        ${marks.length ? `<div class="guides" role="group" aria-label="Jump to">${marks.map(m => `<button type="button" data-guide="${m.i}">${esc(m.label)}</button>`).join("")}</div>` : ""}
        <div class="deck2" data-noflip style="--back:${Math.min(BACK, bs.length - 1)}">${bs.map(card).join("")}</div>
        <div class="lip"><button type="button" class="flip" data-flip="-1" aria-label="Card before">‹</button><span class="holder"><b>${esc(open.label)}</b><small>Card <span class="ci">${at + 1}</span> of ${bs.length}${cut ? ` (the first ${bs.length} of ${open.books.length})` : ""}</small></span><button type="button" class="flip" data-flip="1" aria-label="Next card">›</button></div></section>`;
    // the open drawer's cards come right after it; the grid fills the rest of its row with the next drawers (dense), so the tray is always just below
    el.innerHTML = `<div class="cabinet" role="group" aria-label="Drawers">${gs.map(g => { const w = range(g); return `<button type="button" class="drawer${g === open ? " open" : ""}" data-drawer="${esc(g.label)}" aria-expanded="${g === open}" style="${covers.paint(g.books[0])}">
        <span class="holder"><b>${esc(g.label)}</b><small>${g.books.length} card${g.books.length === 1 ? "" : "s"}</small>${w ? `<small>${esc(w)}</small>` : ""}</span><i class="pull"></i></button>${g === open ? tray : ""}`; }).join("")}</div>`;
    const deck = el.querySelector(".deck2"), cards = [...deck.children], ci = el.querySelector(".ci"), box = el.querySelector(".tray"), tabs = [...el.querySelectorAll("[data-guide]")], flips = el.querySelectorAll("[data-flip]");
    let cur = at;
    const show = (n, focus) => {
      cur = Math.max(0, Math.min(cards.length - 1, n));
      (ui.at ||= {})[open.label] = cur;
      cards.forEach((c, i) => {
        const k = i - cur;
        c.style.setProperty("--k", k);
        c.classList.toggle("past", k < 0); c.classList.toggle("front", k === 0); c.classList.toggle("far", k > BACK);
        c.classList.toggle("offdeck", k < -2 || k > BACK + 2); // well out of sight: not drawn at all, so flipping stays smooth in a big drawer
        for (const [a, v] of [["data-noopen", ""], ["data-cue", "Flip"], ["data-cue-small", ""]]) k ? c.setAttribute(a, v) : c.removeAttribute(a); // a card behind comes forward; only the front one opens
        c.tabIndex = k === 0 ? 0 : -1;
      });
      ci.textContent = cur + 1; flips[0].disabled = cur === 0; flips[1].disabled = cur === cards.length - 1;
      const here = tabs.filter(t => +t.dataset.guide <= cur).at(-1); tabs.forEach(t => t.setAttribute("aria-current", t === here));
      if (focus) cards[cur]?.focus({ preventScroll: true });
    };
    show(cur);
    // the wheel scrolls the page, until you're working in the drawer; then a notch is a card (a trackpad's small scrolls add up:
    // a card per 60 px, at most one every 70 ms), and at either end the page scrolls again
    let wheelT = 0, pending = 0;
    box.addEventListener("wheel", e => {
      if (!box.contains(document.activeElement)) return;
      const px = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
      if (px > 0 ? cur === cards.length - 1 : cur === 0) return;
      e.preventDefault();
      if (Math.sign(px) !== Math.sign(pending)) pending = 0;
      pending += px;
      const now = performance.now();
      if (Math.abs(pending) < 60 || now - wheelT < 70) return;
      wheelT = now; show(cur + Math.sign(pending)); pending = 0;
    }, { passive: false });
    box.addEventListener("keydown", e => {
      if (e.target.closest(".guides,.lip")) return;
      const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, PageDown: 10, PageUp: -10 }[e.key];
      if (d) { e.preventDefault(); show(cur + d, true); }
      if (e.key === "Home") { e.preventDefault(); show(0, true); }
      if (e.key === "End") { e.preventDefault(); show(cards.length - 1, true); }
    });
    let sw = null, swiped = false;
    deck.addEventListener("pointerdown", e => { sw = { x: e.clientX, y: e.clientY }; swiped = false; });
    deck.addEventListener("pointerup", e => { if (!sw) return; const dx = e.clientX - sw.x, dy = e.clientY - sw.y; sw = null; if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.4) { swiped = true; show(cur + (dx < 0 ? 1 : -1)); setTimeout(() => { swiped = false; }, 0); } });
    deck.addEventListener("pointercancel", () => { sw = null; });
    deck.addEventListener("click", e => { if (swiped) return e.stopPropagation(); const c = e.target.closest(".card4"); if (c && !c.classList.contains("front")) { e.stopPropagation(); show(cards.indexOf(c), true); } }, true);
    el.querySelector(".cabinet").addEventListener("click", e => {
      const f = e.target.closest("[data-flip]"); if (f) return show(cur + +f.dataset.flip);
      const g = e.target.closest("[data-guide]"); if (g) return show(+g.dataset.guide);
      const d = e.target.closest("[data-drawer]"); if (!d || d.dataset.drawer === ui.drawer) return;
      const was = d.getBoundingClientRect().top; ui.drawer = d.dataset.drawer; rerender();
      const now = el.querySelector(".drawer.open"); if (!now) return;
      now.focus({ preventScroll: true });
      scrollBy({ top: now.getBoundingClientRect().top - was, behavior: "instant" }); // the drawer you opened stays under your finger, whatever closed above it
      const t = el.querySelector(".tray").getBoundingClientRect(), head = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--hh")) || 120; // then as far as needed to see its cards
      if (t.bottom > innerHeight) scrollBy({ top: Math.min(t.bottom - innerHeight + 12, t.top - head - 12), behavior: calm() ? "auto" : "smooth" });
    });
  }

  return { stack, sky, drawers };
}
