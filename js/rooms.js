// Sheets: the diary and the acquisitions desk. Each is one function: render(el, ctx) where ctx = { library, covers, tasteFor, ui, rerender, onOpen, onShelved, toast }.
// The rooms keep their own filter state in ctx.ui and call ctx.rerender() after changing it.
import { isbn13, isbnsOf } from "./identity.js?v=e641803c3d";
import { STATUS, finishedIn, MONTHS_SHORT, parseDay, today } from "./library.js?v=e641803c3d";
import { CATS, clothOf } from "./covers.js?v=e641803c3d";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const yr = y => (y == null || y === "" ? "" : +y < 0 ? Math.abs(+y) + " BCE" : String(y));
const norm = s => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const chips = (name, opts, cur) => `<div class="chipset" role="group">${opts.map(([k, l, n]) => `<button type="button" class="chip" data-${name}="${esc(k)}" aria-pressed="${cur === k}">${esc(l)}${n != null ? `<small>${n}</small>` : ""}</button>`).join("")}</div>`;

// ---------------- the diary ----------------
export function diary(el, { library, covers, ui, rerender, prefs }) {
  const st = library.stats(), y = new Date().getFullYear();
  const goal = +prefs.get("goal") || 24;
  // heatmap: 53 weeks ending this week
  const end = new Date(); const start = new Date(end); start.setDate(start.getDate() - 364 - ((end.getDay() + 6) % 7));
  const cells = [], max = Math.max(1, ...Object.values(st.days));
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const k = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"), v = st.days[k] || 0;
    cells.push(`<i class="l${v ? Math.min(4, 1 + Math.floor(3.99 * v / max)) : 0}" title="${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}: ${v} pages"></i>`);
  }
  const year = finishedIn(library.all(), y), fin = year.books, months = year.months.map(m => m.books);
  const C = 2 * Math.PI * 52, fr = Math.min(1, fin.length / goal);
  const sessions = library.all().flatMap(b => (b.sessions || []).map(s => ({ ...s, b }))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  const left = Math.max(1, Math.round((new Date(y + 1, 0, 1) - new Date()) / 864e5)), need = Math.max(0, goal - fin.length);
  el.innerHTML = `<div class="roomhead"><div><h2>The diary</h2><p>Kept from the pages you log and the candles you light.</p></div></div>
    <div class="dgrid">
      <div class="card ledger"><h3>Pages, day by day</h3><div class="heat" style="--rows:7">${cells.join("")}</div>
        <p class="hint">Brighter squares are bigger reading days. ${st.streak ? `You're on a ${st.streak}-day streak.` : "Log a page today to start a streak."}</p></div>
      <div class="card"><h3>${y} goal</h3><div class="goal"><svg viewBox="0 0 130 130" width="130" height="130" role="img" aria-label="${fin.length} of ${goal}"><circle cx="65" cy="65" r="52" fill="none" class="gtr" stroke-width="12"/><circle cx="65" cy="65" r="52" fill="none" class="gfl" stroke-width="12" stroke-linecap="round" stroke-dasharray="${C * fr} ${C}" transform="rotate(-90 65 65)"/><text x="65" y="66" text-anchor="middle" class="gn">${fin.length}</text><text x="65" y="88" text-anchor="middle" class="gs">of ${goal}</text></svg>
        <div><p>${need ? `${need} to go, ${left} days left.` : "Goal reached."}</p><label class="hint" for="goalin">Yearly goal</label> <input id="goalin" type="number" min="1" max="365" value="${goal}"></div></div></div>
      <div class="card"><h3>Numbers</h3><dl class="nums"><div><dt>Books read</dt><dd>${st.read}</dd></div><div><dt>Pages read</dt><dd>${st.pages.toLocaleString("en-GB")}</dd></div><div><dt>Hours by candle</dt><dd>${(st.minutes / 60).toFixed(1)}</dd></div><div><dt>Average stars</dt><dd>${st.avg ? st.avg.toFixed(1) : "–"}</dd></div><div><dt>Authors</dt><dd>${st.authors}</dd></div><div><dt>Waiting for stars</dt><dd>${st.unrated}</dd></div></dl></div>
      <div class="card wide"><h3>Finished in ${y}</h3>
        <div class="months">${months.map((bs, m) => `<div class="mo"><div class="stack">${bs.map(b => `<button type="button" class="chipbk" data-book="${esc(b.id)}" style="${covers.paint(b)}" title="${esc(b.title)}"></button>`).join("")}</div><span>${MONTHS_SHORT[m]}</span></div>`).join("")}</div>
        ${fin.length ? "" : `<p class="hint">Books you mark as finished this year will stack up here by month.</p>`}</div>
      <div class="card wide"><h3>Recent sessions</h3>${sessions.length ? `<ol class="sess">${sessions.map(s => `<li><button type="button" class="lnk" data-book="${esc(s.b.id)}">${esc(s.b.title)}</button><span>${esc(s.date)}</span><span>${s.minutes} min</span><span>${s.to > s.from ? `p. ${s.from}–${s.to}` : ""}</span></li>`).join("")}</ol>` : `<p class="hint">Open a book you're reading, turn to its reading log and light the candle when you sit down to read.</p>`}</div>
    </div>`;
  el.querySelector("#goalin").onchange = e => { prefs.set("goal", Math.max(1, +e.target.value || 24)); rerender(); };
}

// ---------------- the acquisitions desk ----------------
// Typing a title offers matching books from the stacks (the built-in list: nothing is sent anywhere); picking one fills in the rest.
export function acquire(el, { library, covers, ui, onShelved, toast, stacks }) {
  const A = ui.acq ||= { title: "", author: "", category: "Epic Fantasy", status: "to-read", pages: "", year: "", isbn: "", series: "", seriesIndex: "", cloth: null, coverData: null };
  // your own shelves first (the fullest first), then the built-in ones
  const mine = new Map(); for (const b of library.all()) if (b.category) mine.set(b.category, (mine.get(b.category) || 0) + 1);
  const shelves = [...new Set([...[...mine].sort((a, b) => b[1] - a[1]).map(x => x[0]), ...CATS])];
  if (!shelves.includes(A.category)) A.category = shelves[0];
  el.innerHTML = `<div class="roomhead"><div><h2>Acquisitions</h2><p>Bind a new book and shelve it. Drag the book to turn it over.</p></div><button type="button" class="btn ghost" data-goto-import>Bring your library</button></div>
    <div class="acq">
      <form class="card" id="acqf">
        <label class="lbl" for="a-t">Title</label><input id="a-t" required value="${esc(A.title)}" autocomplete="off" placeholder="Start typing to look it up" aria-controls="a-sug">
        <div id="a-sug" class="a-sug" role="group" aria-label="Matching books" hidden></div>
        <div id="a-hint"></div>
        <label class="lbl" for="a-a">Author</label><input id="a-a" required list="a-al" value="${esc(A.author)}"><datalist id="a-al">${[...new Set(library.all().map(b => b.author).filter(Boolean))].sort().map(a => `<option value="${esc(a)}">`).join("")}</datalist>
        <div class="two"><div><label class="lbl" for="a-s">Series</label><input id="a-s" value="${esc(A.series)}"></div><div><label class="lbl" for="a-n">No.</label><input id="a-n" value="${esc(A.seriesIndex)}"></div></div>
        <div class="two"><div><label class="lbl" for="a-p">Pages</label><input id="a-p" type="number" min="1" value="${esc(A.pages)}"></div><div><label class="lbl" for="a-y">Year written</label><input id="a-y" type="number" value="${esc(A.year)}" placeholder="e.g. 1954"></div></div>
        <label class="lbl" for="a-i">ISBN (optional)</label><input id="a-i" value="${esc(A.isbn)}" autocomplete="off" placeholder="On the back cover, above the barcode">
        <label class="lbl" for="a-c">Shelf</label><select id="a-c">${shelves.map(c => `<option${A.category === c ? " selected" : ""}>${esc(c)}</option>`).join("")}</select>
        <span class="lbl">Where it goes</span>${chips("astatus", [["read", "Already read"], ["reading", "Reading now"], ["to-read", "Up next"], ["recommended", "Wishlist"], ["dropped", STATUS.dropped]], A.status)}
        <span class="lbl">Binding</span><div class="swatches">${["", "#6A2C2A", "#24456A", "#2D6340", "#86641F", "#523A63", "#2B2B2B", "#953E2E", "#21457A"].map(c => `<button type="button" class="sw${(A.cloth || "") === c ? " on" : ""}" data-cloth="${c}" style="--c:${c || clothOf(A.category)}" aria-label="${c ? "Cloth " + c : "Shelf colour"}"></button>`).join("")}</div>
        <label class="lbl" for="a-f">Cover photo (optional)</label><input id="a-f" type="file" accept="image/*">
        <div class="row"><button class="btn ink big">Shelve it</button><button type="button" class="btn ghost" data-areset>Clear</button></div>
      </form>
      <div class="preview" id="apv" aria-hidden="true"></div>
    </div>`;
  const f = el.querySelector("#acqf"), pv = el.querySelector("#apv");
  let rot = -28, tilt = -6;
  const draw = () => {
    const b = { id: "new-" + (A.title || "x"), title: A.title || "Untitled", author: A.author || "Author", category: A.category, pages: +A.pages || 320, cloth: A.cloth || undefined, coverData: A.coverData, status: A.status };
    const { h, t, w } = covers.dims(b), k = 2.1;
    pv.innerHTML = `<div class="pvb" style="--W:${Math.round(w * k)}px;--H:${Math.round(h * k)}px;--T:${Math.round(t * k)}px;${covers.paint(b)};transform:rotateX(${tilt}deg) rotateY(${rot}deg)">
      <div class="f3 front"><div class="cov">${covers.front(b)}</div></div><div class="f3 back"></div><div class="f3 spine">${covers.spine(b)}</div><div class="f3 edge"></div><div class="f3 top"></div><div class="f3 bottom"></div></div>`;
  };
  draw();
  const sync = () => {
    const v = id => f.querySelector(id).value;
    Object.assign(A, { title: v("#a-t"), author: v("#a-a"), series: v("#a-s"), seriesIndex: v("#a-n"), pages: v("#a-p"), year: v("#a-y"), isbn: v("#a-i"), category: v("#a-c") });
    const nt = norm(A.title).replace(/[^a-z0-9]/g, "");
    const isbn = isbn13(A.isbn), dup = (isbn && library.all().find(b => isbnsOf(b).includes(isbn))) || (nt.length > 3 && library.all().find(b => norm(b.title).replace(/[^a-z0-9]/g, "") === nt));
    el.querySelector("#a-hint").innerHTML = dup ? `<p class="warn">“${esc(dup.title)}” is already here (${STATUS[dup.status]}). <button type="button" class="lnk" data-book="${esc(dup.id)}">Open it</button></p>` : "";
    draw();
  };
  f.addEventListener("input", sync);
  // ---- suggestions from the stacks ----
  const box = f.querySelector("#a-sug"), tIn = f.querySelector("#a-t");
  let asked = 0, wait = 0, offers = [];
  const hush = () => { asked++; clearTimeout(wait); box.hidden = true; };
  const suggest = async () => {
    const q = tIn.value.trim(), n = ++asked;
    if (!stacks || q.length < 2) return hush();
    const slow = setTimeout(() => { if (n === asked) { box.innerHTML = `<p class="hint">Looking…</p>`; box.hidden = false; } }, 350);
    const found = await stacks.search(q, { limit: 6 }).catch(() => []);
    clearTimeout(slow);
    if (n !== asked || !box.isConnected) return; // you've typed on, or closed the sheet
    offers = found; box.hidden = !found.length;
    const key = b => norm(b.title + "|" + b.author).replace(/[^a-z0-9|]/g, ""), have = new Set(library.all().map(key));
    box.innerHTML = found.map((r, i) => `<button type="button" class="a-sg" data-sug="${i}"><b>${esc(r.title)}</b><span>${esc(r.author || "")}${r.year != null ? `, ${esc(yr(r.year))}` : ""}</span>${have.has(key(r)) ? `<small>on your shelves</small>` : ""}</button>`).join("");
  };
  const choose = r => {
    hush();
    const set = (id, v) => { f.querySelector(id).value = v ?? ""; };
    set("#a-t", r.title); set("#a-a", r.author); set("#a-s", r.series); set("#a-n", r.seriesIndex); set("#a-p", r.pages); set("#a-y", r.year);
    // the shelf you keep this series on, else the one that holds most of your books by this author
    const most = bs => { const n = new Map(); for (const b of bs) if (b.category) n.set(b.category, (n.get(b.category) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0]; };
    const kin = (r.series && most(library.all().filter(b => b.series === r.series))) || most(library.all().filter(b => b.author === r.author));
    if (kin) { set("#a-c", kin); el.querySelectorAll(".sw")[0].style.setProperty("--c", clothOf(kin)); }
    A.record = r; sync();
    f.querySelector("[data-astatus][aria-pressed=true]")?.focus();
  };
  tIn.addEventListener("input", () => { clearTimeout(wait); wait = setTimeout(suggest, 140); });
  box.addEventListener("click", e => { const b = e.target.closest("[data-sug]"); if (b) choose(offers[+b.dataset.sug]); });
  f.addEventListener("keydown", e => {
    if (box.hidden || !(e.target === tIn || box.contains(e.target))) return;
    const bs = [...box.querySelectorAll("button")], i = bs.indexOf(document.activeElement);
    if (e.key === "ArrowDown" && bs.length) { e.preventDefault(); bs[Math.min(bs.length - 1, i + 1)].focus(); }
    if (e.key === "ArrowUp" && i >= 0) { e.preventDefault(); (bs[i - 1] || tIn).focus(); }
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); hush(); tIn.focus(); }
  });
  stacks?.size().catch(() => {}); // open the list now, so the first letters find it ready
  if (A.title && !A.author) suggest(); // arriving from Find with a title typed
  f.querySelector("#a-c").addEventListener("change", () => { sync(); el.querySelectorAll(".sw")[0].style.setProperty("--c", clothOf(A.category)); });
  f.addEventListener("click", e => {
    const t = e.target.closest("[data-astatus],[data-cloth],[data-areset]"); if (!t) return;
    if (t.dataset.astatus) { A.status = t.dataset.astatus; f.querySelectorAll("[data-astatus]").forEach(x => x.setAttribute("aria-pressed", x === t)); }
    if (t.dataset.cloth != null) { A.cloth = t.dataset.cloth || null; f.querySelectorAll(".sw").forEach(x => x.classList.toggle("on", x === t)); draw(); }
    if ("areset" in t.dataset) { ui.acq = null; acquire(el, arguments[1] || { library, covers, ui, onShelved, toast }); }
  });
  f.querySelector("#a-f").addEventListener("change", e => {
    const file = e.target.files[0]; if (!file) return;
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const c = document.createElement("canvas"), W = 220, H = Math.round(W * img.height / img.width);
      c.width = W; c.height = Math.min(H, 340);
      c.getContext("2d").drawImage(img, 0, 0, W, H);
      A.coverData = c.toDataURL("image/jpeg", 0.78);
      URL.revokeObjectURL(url); draw();
    };
    img.src = url;
  });
  f.addEventListener("submit", e => {
    e.preventDefault(); sync();
    const num = s => { const n = parseInt(s, 10); return isNaN(n) ? null : n; };
    if (A.isbn.trim() && !isbn13(A.isbn)) { toast("That ISBN isn't right. Check the numbers, or leave it empty.", false); return f.querySelector("#a-i").focus(); }
    // still the book you picked: keep its catalogue IDs, and where each fact came from
    const R = A.record, same = R && R.title === A.title.trim() && R.author === A.author.trim();
    const now = { title: A.title.trim(), author: A.author.trim(), series: A.series.trim() || null, seriesIndex: A.seriesIndex.trim() || null, pages: num(A.pages), year: num(A.year) };
    const isbn = isbn13(A.isbn), known = !same ? {} : { ids: R.ids, ...(R.isbns ? { isbns: R.isbns } : {}), ...(R.seriesIds && now.series === R.series ? { seriesIds: R.seriesIds } : {}),
      from: Object.fromEntries(Object.entries(R.from).filter(([k]) => (k === "isbns" && !isbn) || (k in now && String(now[k]) === String(R[k])))) };
    const r = library.act("add", null, { ...known, ...(isbn ? { isbns: [isbn], from: { ...known.from, isbns: "you" } } : {}), title: A.title, author: A.author, series: A.series.trim() || null, seriesIndex: A.seriesIndex.trim() || null, pages: num(A.pages), year: num(A.year), category: A.category, status: A.status, cloth: A.cloth || undefined, coverData: A.coverData || undefined, note: null });
    toast(r.message, r.ok);
    if (r.ok) { ui.acq = null; onShelved(r.id); }
  });
  // drag to turn the preview over
  let drag = null;
  pv.addEventListener("pointerdown", e => { drag = { x: e.clientX, y: e.clientY, r: rot, t: tilt }; pv.setPointerCapture(e.pointerId); });
  pv.addEventListener("pointermove", e => { if (!drag) return; rot = drag.r + (e.clientX - drag.x) * 0.6; tilt = Math.max(-35, Math.min(35, drag.t - (e.clientY - drag.y) * 0.3)); pv.firstElementChild.style.transform = `rotateX(${tilt}deg) rotateY(${rot}deg)`; });
  pv.addEventListener("pointerup", () => { drag = null; });
}
