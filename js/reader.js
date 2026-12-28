// Reader: the opened book.
// Interface: createReader({ library, covers, tasteFor, sound, timer, toast, anchorFor, prefs }) -> { open(id, fromEl, opts), close(), current() }
//  - open() flies a 3D copy of the book from the shelf to the centre (FLIP), turns it to show the cover,
//    swings the cover open, then shows a two-page spread. Four spreads: the title page and your verdict,
//    the reading log, marginalia and a commonplace book, kin and colophon. Page turns animate a leaf.
//  - Everything that changes data goes through library.act(); the reader repaints on every library change.
//  - anchorFor(id) returns the shelf element to fly back to on close (or null).
import { STATUS, COPIES, pace, finishedOn, ownFinish, hasRead, today, fmtFinished, finishDate, MONTHS } from "./library.js?v=e641803c3d";
import { isbn13, bookId } from "./identity.js?v=e641803c3d";
import { LISTS } from "./taste.js?v=e641803c3d";
import { CATS } from "./covers.js?v=e641803c3d";
import { clock } from "./timer.js?v=e641803c3d";
import { input as starInput } from "./stars.js?v=e641803c3d";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const yr = y => (y == null || y === "" ? "" : +y < 0 ? Math.abs(+y) + " BCE" : String(y));
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = ms => new Promise(r => setTimeout(r, ms));
const fmtDay = s => fmtFinished(s);
const SPREADS = ["Title", "Reading log", "Marginalia", "Kin"];

export function createReader({ library, covers, tasteFor, sound, timer, toast, anchorFor, prefs }) {
  const dlg = document.createElement("dialog");
  dlg.className = "reader";
  dlg.setAttribute("aria-label", "Open book");
  dlg.innerHTML = `<div class="stage"></div>`;
  document.body.appendChild(dlg);
  const stage = dlg.querySelector(".stage");
  let finRating = 0, finReact = null;
  let id = null, spread = 0, side = 0, finishing = false, confirmDel = false, returnFocus = null, tick = null;

  const narrow = () => innerWidth < 780;
  const size = () => {
    const pw = narrow() ? Math.min(420, innerWidth - 28) : Math.min(430, (innerWidth - 120) / 2);
    const ph = Math.min(pw * 1.42, innerHeight - (narrow() ? 150 : 110));
    return { pw: Math.round(Math.min(pw, ph / 1.3)), ph: Math.round(ph) };
  };
  const book = () => library.get(id);

  // ---------- page builders ----------
  const stars = (r, kind) => starInput(r, `data-rk="${kind}"`);
  const REACT = [["loved", "Loved it"], ["fine", "It was fine"], ["not-for-me", "Not for me"]];
  const reacts = (cur, attr) => `<div class="vseg" role="group" aria-label="How it landed">${REACT.map(([k, l]) => `<button type="button" ${attr}="${k}" aria-pressed="${cur === k}">${l}</button>`).join("")}</div>`;

  // a year and a month to pick from: selects #<k>-fy and #<k>-fm
  const whenPick = (k, f) => {
    const Yn = new Date().getFullYear(), had = +f.slice(0, 4) || Yn;
    return `<div><label class="lbl" for="${k}-fy">Finished in</label><select id="${k}-fy"><option value="">Not set</option>${Array.from({ length: Yn - Math.min(had, Yn - 60) + 1 }, (_, i) => Yn - i).map(y => `<option${String(y) === f.slice(0, 4) ? " selected" : ""}>${y}</option>`).join("")}</select></div>
      <div><label class="lbl" for="${k}-fm">Month</label><select id="${k}-fm"><option value="">Not sure</option>${MONTHS.map((n, i) => { const m = String(i + 1).padStart(2, "0"); return `<option value="${m}"${f.slice(5, 7) === m ? " selected" : ""}>${n}</option>`; }).join("")}</select></div>`;
  };
  const TIMES = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth", "Ninth", "Tenth"];
  const before = b => (b.reads || []).filter(r => !r.stopped).length; // finished reads before the one the book's own fields hold
  const often = n => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

  // every read of this book, newest first, and a way to add one from before you kept track
  function readsPart(b) {
    if (!hasRead(b) && b.status !== "reading" && b.status !== "to-read") return "";
    let n = 0;
    const row = (r, i) => {
      const label = r.stopped ? "Not finished" : TIMES[n] ? `${TIMES[n]} time` : `Read ${n + 1}`; if (!r.stopped) n++;
      return `<li><div><b>${label}</b> <span>${r.stopped ? `stopped at page ${r.page || 0}, ${esc(fmtDay(r.stopped))}` : r.finished ? esc(fmtDay(r.finished)) : "no date"}</span>${r.rating ? ` <span class="rd-st" aria-label="${r.rating} stars">★ ${+(+r.rating).toFixed(2)}</span>` : ""}${i < 0 ? "" : `<button type="button" class="rx" data-unread="${i}" aria-label="Remove this read" title="Remove this read">×</button>`}</div>${r.thoughts ? `<p>${esc(r.thoughts)}</p>` : ""}</li>`;
    };
    const rows = (b.reads || []).map(row);
    if (b.status === "read" && rows.length) rows.push(row({ finished: ownFinish(b), rating: b.rating, thoughts: b.thoughts }, -1));
    return `${rows.length ? `<h3 class="mt">Every time you read it</h3><ol class="rd-list">${rows.reverse().join("")}</ol>` : ""}
      <details class="rd-add"><summary>${hasRead(b) ? "Add an earlier read" : "I've read this before"}</summary><form data-r="read-form">
        <div class="rd-pick">${whenPick("r", "")}<div><label class="lbl" for="r-st">Stars</label><select id="r-st"><option value="">None</option>${Array.from({ length: 20 }, (_, i) => 5 - i / 4).map(s => `<option value="${s}">${s}</option>`).join("")}</select></div></div>
        <button class="btn ink">Add it</button></form></details>`;
  }

  function titlePage(b) {
    const f = finishedOn(b), ser = b.series ? `${esc(b.series)}${b.seriesIndex ? ", book " + esc(b.seriesIndex) : ""}` : "";
    return `<div class="pg title-pg">
      <div class="orn" aria-hidden="true">❦</div>
      <h2>${esc(b.title)}</h2>
      <p class="tp-au">${esc(b.author || "Unknown author")}</p>
      ${ser ? `<p class="ser">${ser}</p>` : ""}
      <p class="imp">${esc(b.category || "Other")}${covers.yearOf(b) != null ? ", " + esc(yr(covers.yearOf(b))) : ""}${covers.pagesOf(b) ? `<br>${covers.pagesOf(b)} pages` : ""}</p>
      ${(b.lists || []).length ? `<p class="lsts">${b.lists.map(l => `<span>${esc(LISTS[l] || l)}</span>`).join("")}</p>` : ""}
      <p class="tp-why">${esc(tasteFor(b).why)}</p>
      ${b.status === "read" ? `<div class="stamp${f ? "" : " plain"}" aria-label="Finished"><span>Finished</span><small>${f ? esc(fmtDay(f)) : "on the shelf"}</small></div>` : ""}
    </div>`;
  }

  function verdictPage(b) {
    if (finishing) return `<form class="pg" data-r="finish-form"><h3>You finished it</h3><p class="hint">${before(b) ? "Your stars and line from last time are filled in. Change what's different: the earlier read keeps its own." : "How many stars, and how did it land?"}</p>
      ${stars(finRating, "fin")}
      ${reacts(finReact, "data-freact")}
      <label class="lbl" for="fin-line">A line to remember it by</label><textarea id="fin-line" class="hand">${esc(b.thoughts || "")}</textarea>
      <div class="row"><button class="btn ink">Shelve it</button><button type="button" class="btn ghost" data-r="cancel-finish">Not yet</button></div></form>`;
    const A = (k, l, ghost) => `<button type="button" class="btn ${ghost ? "ghost" : "ink"}" data-act="${k}">${l}</button>`;
    const acts = {
      recommended: A("queue", "Add to Up next") + A("start", "Start reading", 1) + A("markRead", "I've read it", 1) + A("dismiss", "Not for me", 1),
      "to-read": A("start", b.putDown ? "Pick it up again" : "Start reading") + A("pin", b.priority ? "Unpin" : "Pin to the top", 1)
        + (before(b) ? A("markRead", "I've read it again", 1) + A("keepRead", "Not reading it again", 1) : A("markRead", "I've read it", 1) + A("wishlist", "Back to wishlist", 1)) + (b.putDown && !before(b) ? A("drop", "Drop it for good", 1) : ""),
      reading: `<button type="button" class="btn ink" data-r="finish">Finished it</button>` + `<button type="button" class="btn ghost" data-go="1">Log progress</button>`
        + A("putDown", "Put it down for now", 1) + (before(b) ? A("keepRead", "Not reading it again", 1) : A("drop", "Drop it", 1)) + (b.beforeStart ? A("unstart", "Started by mistake", 1) : ""),
      read: A("reread", "Read it again", 1),
      dropped: A("start", "Pick it up again") + A("markRead", "I finished it", 1) + A("wishlist", "Back to wishlist", 1),
      dismissed: A("wishlist", "Restore to wishlist", 1) + A("drop", "I started it, then stopped", 1),
    }[b.status] || "";
    const pct = b.pages && b.currentPage ? Math.min(100, Math.round(100 * b.currentPage / b.pages)) : 0;
    const rated = hasRead(b) || b.status === "reading" || b.status === "dropped", times = before(b) + (b.status === "read");
    return `<div class="pg vd">
      <p class="state"><span class="pill ${b.status}">${STATUS[b.status]}</span>${b.startedDate ? ` Started ${esc(fmtDay(b.startedDate))}.` : ""}${b.putDown ? ` Put down ${esc(fmtDay(b.putDown.date))}${b.putDown.page ? ` at page ${b.putDown.page}` : ""}.` : ""}${b.dropped ? ` Stopped${b.dropped.date ? " " + esc(fmtDay(b.dropped.date)) : ""}${b.dropped.page ? ` at page ${esc(b.dropped.page)}` : ""}.` : ""}${before(b) ? ` <button type="button" class="lnk" data-go="1" data-leaf="${b.status === "reading" ? 1 : 0}">Read ${often(times)}${b.status === "read" ? "" : " before"}</button>` : ""}</p>
      ${b.status === "reading" ? `<div class="ribbon"><i style="width:${pct}%"></i></div><p class="hint">Page ${b.currentPage || 0}${b.pages ? ` of ${b.pages} (${pct}%)` : ""}</p>` : ""}
      <h3>Your verdict</h3>
      <div class="vrow">${rated ? stars(b.rating, "book") : `<p class="hint">Stars open once you've read it.</p>`}
        <button type="button" class="heart" data-act="favourite" aria-pressed="${!!b.favorite}" aria-label="${b.favorite ? "A favourite. Remove from favourites" : "Mark as a favourite"}" title="${b.favorite ? "A favourite" : "Mark as a favourite"}">${b.favorite ? "♥" : "♡"}</button></div>
      ${hasRead(b) || b.status === "dropped" ? reacts(b.reaction, "data-react") : ""}
      ${b.thoughts ? `<p class="hand quote">“${esc(b.thoughts)}”</p>` : ""}
      <div class="own" role="group" aria-label="Copies you own"><span class="own-l">On my shelves</span>${Object.entries(COPIES).map(([k, l]) =>
        `<button type="button" class="own-c" data-act="own" data-copy="${k}" aria-pressed="${(b.copies || []).includes(k)}">${l}</button>`).join("")}</div>
      <div class="row wrap acts">${acts}</div>
    </div>`;
  }

  function logPage(b) {
    if (b.status !== "reading") {
      return `<div class="pg"><h3>Reading log</h3><p class="hint">${b.status === "read" ? `Finished ${esc(fmtDay(ownFinish(b)) || "some time ago")}.` : b.status === "dropped" ? `You stopped${b.dropped?.page ? ` at page ${esc(b.dropped.page)}` : ""}. Pick it up again and it carries on from there.` : "Start reading to keep a log of pages and sessions."}</p>${spark(b)}
        ${b.status !== "read" ? `<button type="button" class="btn ink" data-act="start">${b.status === "dropped" ? "Pick it up again" : "Start reading"}</button>` : ""}${readsPart(b)}</div>`;
    }
    const p = pace(b), pct = b.pages ? Math.min(100, Math.round(100 * (b.currentPage || 0) / b.pages)) : 0;
    let eta = "";
    if (p?.daysLeft) { const d = new Date(); d.setDate(d.getDate() + p.daysLeft); eta = ` At this pace you'll finish around ${d.toLocaleDateString("en-GB", { day: "numeric", month: "long" })}.`; }
    const run = timer.running(), mine = run && run.id === b.id;
    return `<div class="pg"><h3>Bookmark</h3>
      <div class="bigpage"><button type="button" data-step="-1" aria-label="Back one page">−</button>
        <form data-r="log-form"><label class="sr" for="pg-in">Page you're on</label><input id="pg-in" type="number" inputmode="numeric" min="0" value="${b.currentPage || 0}"></form>
        <button type="button" data-step="1" aria-label="Forward one page">+</button></div>
      <p class="hint center">${b.pages ? `of ${b.pages} pages` : "Add the page count in the colophon"}</p>
      <div class="row center">${[10, 25, 50].map(n => `<button type="button" class="chip" data-step="${n}">+${n}</button>`).join("")}</div>
      <div class="ribbon"><i style="width:${pct}%"></i></div>
      <p class="hint">${p ? `About ${Math.round(p.perDay)} pages a day.${eta}` : "Log a page on two different days to see your pace."}</p>
      ${spark(b)}
      <div class="candle ${mine ? "lit" : ""}" aria-live="polite">
        <div class="cn" aria-hidden="true"><i class="flame"></i><i class="wax" style="--burn:${mine ? Math.min(.8, timer.elapsed() / 7200) : 0}"></i></div>
        ${mine ? `<div><b class="clock">${clock(timer.elapsed())}</b><p class="hint">A session is running.</p><button type="button" class="btn ink" data-r="snuff">Snuff it out</button></div>`
          : run ? `<div><p class="hint">A session is running for another book.</p></div>`
          : `<div><p class="hint">Time a reading session.</p><button type="button" class="btn ghost" data-r="light">Light the candle</button></div>`}
      </div>
      <form class="ask" data-r="snuff-form" hidden><label class="lbl" for="snuff-pg">Which page did you reach?</label><div class="row"><input id="snuff-pg" type="number" min="0" value="${b.currentPage || 0}"><button class="btn ink">Log session</button></div></form>
    </div>`;
  }

  function spark(b) {
    const L = b.progressLog || [];
    if (L.length < 2 || !b.pages) return "";
    const W = 300, H = 60, t0 = new Date(L[0].date).getTime(), span = Math.max(1, new Date(L[L.length - 1].date).getTime() - t0);
    const pts = L.map(p => `${4 + (W - 8) * (new Date(p.date).getTime() - t0) / span},${H - 4 - (H - 8) * p.page / b.pages}`).join(" ");
    return `<svg class="pspark" viewBox="0 0 ${W} ${H}" role="img" aria-label="Pages over time"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;
  }

  function sessionsPage(b) {
    const S = (b.sessions || []).slice().reverse();
    const mins = S.reduce((s, x) => s + x.minutes, 0), pages = S.reduce((s, x) => s + Math.max(0, x.to - x.from), 0);
    return `<div class="pg"><h3>Sessions</h3>
      ${S.length ? `<p class="hint">${S.length} session${S.length === 1 ? "" : "s"}, ${Math.round(mins / 6) / 10} hours${mins && pages ? `, about ${Math.round(pages / mins * 60)} pages an hour` : ""}.</p>
      <ol class="sess">${S.slice(0, 12).map(s => `<li><span>${esc(fmtDay(s.date))}</span><span>${s.minutes} min</span><span>${s.to > s.from ? `p. ${s.from}–${s.to}` : "–"}</span></li>`).join("")}</ol>`
      : `<p class="hint">No timed sessions yet. Light the candle on the facing page when you sit down to read.</p>`}
      ${(b.progressLog || []).length ? `<h3 class="mt">Pages logged</h3><ol class="sess">${b.progressLog.slice().reverse().slice(0, 8).map(p => `<li><span>${esc(fmtDay(p.date))}</span><span>page ${p.page}</span><span></span></li>`).join("")}</ol>` : ""}
      ${b.status === "reading" ? readsPart(b) : ""}
    </div>`;
  }

  const marginalia = b => `<div class="pg ruled"><h3>Marginalia</h3>
    <label class="sr" for="marg">Your notes</label><textarea id="marg" class="hand big" data-r="marg" placeholder="Write in the margins…">${esc(b.thoughts || "")}</textarea>
    <p class="hint">Saved when you click away.</p></div>`;

  const commonplace = b => `<div class="pg"><h3>Commonplace book</h3><p class="hint">Passages worth keeping.</p>
    ${(b.quotes || []).map((q, i) => `<blockquote><p>${esc(q.text)}</p><footer>${q.page ? "p. " + esc(q.page) + ", " : ""}${esc(fmtDay(q.date))} <button type="button" class="rx" data-unquote="${i}" aria-label="Remove passage">×</button></footer></blockquote>`).join("") || ""}
    <form data-r="quote-form"><label class="lbl" for="qt">Copy a passage</label><textarea id="qt" required></textarea>
    <div class="row"><label class="sr" for="qp">Page</label><input id="qp" type="number" min="1" placeholder="Page"><button class="btn ink">Copy it in</button></div></form></div>`;

  function kinPage(b) {
    const kin = library.all().filter(x => x.id !== b.id && x.status !== "dismissed" && ((b.series && x.series === b.series) || x.author === b.author))
      .sort((a, c) => (parseFloat(a.seriesIndex) || 0) - (parseFloat(c.seriesIndex) || 0)).slice(0, 18);
    const near = library.all().filter(x => x.id !== b.id && x.category === b.category && x.status === "recommended" && x.author !== b.author)
      .map(x => ({ x, s: tasteFor(x).score })).sort((a, c) => c.s - a.s).slice(0, 4);
    return `<div class="pg"><h3>${b.series ? "The series and its author" : "More by " + esc(b.author)}</h3>
      ${kin.length ? `<div class="kin">${kin.map(k => `<button type="button" class="mini ${hasRead(k) ? "read" : k.status}" data-kin="${esc(k.id)}" style="${covers.paint(k)}" title="${esc(k.title)} (${STATUS[k.status]})"><span>${esc(String(k.title).split(":")[0])}</span></button>`).join("")}</div><p class="hint">Pale spines are ones you haven't read.</p>` : `<p class="hint">Nothing else by ${esc(b.author)} in the house yet.</p>`}
      <h3 class="mt">Shelved nearby</h3>
      ${near.length ? `<ul class="near">${near.map(({ x }) => `<li><button type="button" class="lnk" data-kin="${esc(x.id)}">${esc(x.title)}</button> <span class="hint">${esc(x.author)}</span></li>`).join("")}</ul>` : `<p class="hint">Nothing nearby on the wishlist.</p>`}
    </div>`;
  }

  const colophon = b => `<form class="pg colo" data-r="edit-form"><h3>Colophon</h3>
    <label class="lbl" for="e-t">Title</label><input id="e-t" value="${esc(b.title)}" required>
    <label class="lbl" for="e-a">Author</label><input id="e-a" value="${esc(b.author || "")}" required>
    <div class="two"><div><label class="lbl" for="e-s">Series</label><input id="e-s" value="${esc(b.series || "")}"></div><div><label class="lbl" for="e-n">No.</label><input id="e-n" value="${esc(b.seriesIndex || "")}"></div></div>
    <div class="two"><div><label class="lbl" for="e-y">Year</label><input id="e-y" type="number" value="${esc(covers.yearOf(b) ?? "")}"></div><div><label class="lbl" for="e-p">Pages</label><input id="e-p" type="number" min="1" value="${esc(covers.pagesOf(b) || "")}"></div></div>
    ${b.status === "read" ? `<div class="two fin3">${whenPick("e", b.finishedDate || "")}</div>` : ""}
    <label class="lbl" for="e-i">ISBN</label><input id="e-i" value="${esc(bookId(b) || "")}" autocomplete="off" placeholder="On the back cover, above the barcode">
    <label class="lbl" for="e-c">Shelf</label><select id="e-c">${CATS.map(c => `<option${(b.category || "Other") === c ? " selected" : ""}>${esc(c)}</option>`).join("")}</select>
    <div class="row"><button class="btn ink">Save</button><span class="grow"></span><button type="button" class="btn ghost danger" data-r="delete">${confirmDel ? "Press again to remove" : "Remove book"}</button></div>
    <p class="hint">Cover from <a href="https://openlibrary.org" target="_blank" rel="noopener">Open Library</a> where one exists.</p></form>`;

  const pagesOf = b => [[titlePage(b), verdictPage(b)], [logPage(b), sessionsPage(b)], [marginalia(b), commonplace(b)], [kinPage(b), colophon(b)]];

  // ---------- painting ----------
  function paint() {
    const b = book();
    if (!b) return close();
    const P = pagesOf(b), { pw, ph } = size();
    const one = narrow();
    const left = one ? P[spread][side] : P[spread][0], right = one ? null : P[spread][1];
    const tabs = SPREADS.map((s, i) => `<button type="button" data-go="${i}" aria-current="${i === spread}">${s}</button>`).join("");
    const keepFocus = document.activeElement?.id;
    stage.querySelector(".spread")?.remove();
    stage.insertAdjacentHTML("beforeend", `<div class="spread${one ? " one" : ""}" style="--pw:${pw}px;--ph:${ph}px">
      <nav class="tabs" aria-label="Sections of the book">${tabs}</nav>
      <button type="button" class="shut" data-r="close" aria-label="Close the book">×</button>
      <div class="leaves"><div class="page l">${left}<span class="folio">${one ? spread * 2 + side + 1 : spread * 2 + 1}</span></div>${right ? `<div class="page r">${right}<span class="folio">${spread * 2 + 2}</span></div>` : ""}
        <button type="button" class="corner prev" data-turn="-1" aria-label="Previous page" ${spread === 0 && side === 0 ? "hidden" : ""}></button>
        <button type="button" class="corner next" data-turn="1" aria-label="Next page" ${spread === SPREADS.length - 1 && (!one || side === 1) ? "hidden" : ""}></button>
      </div></div>`);
    if (keepFocus && document.getElementById(keepFocus)) document.getElementById(keepFocus).focus();
  }

  async function turn(dir, to, leaf = 0) { // leaf: which page of the spread to land on, where only one shows
    if (!dlg.open || !dlg.classList.contains("opened")) return; // a key pressed while the book flies in or out turns nothing
    const one = narrow();
    let ns = spread, nside = side;
    if (to != null) { ns = to; nside = one ? leaf : 0; dir = to > spread ? 1 : -1; if (to === spread) return; }
    else if (one) { nside += dir; if (nside > 1) { ns++; nside = 0; } if (nside < 0) { ns--; nside = 1; } }
    else ns += dir;
    if (ns < 0 || ns >= SPREADS.length) return;
    const was = id, still = () => dlg.open && dlg.classList.contains("opened") && id === was;
    sound.play("page");
    const leaves = stage.querySelector(".leaves");
    if (!calm() && leaves) {
      // the turning leaf lives on the stage, above the spread, so repainting the pages under it doesn't restart it
      const leaf = document.createElement("div"), r = leaves.getBoundingClientRect();
      leaf.className = "leaf " + (dir > 0 ? "fwd" : "back") + (one ? " one" : "");
      leaf.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
      stage.appendChild(leaf);
      await wait(280);
      if (!still()) return leaf.remove(); // closed meanwhile: a closed book isn't remembered as the open one
      spread = ns; side = nside; finishing = false; confirmDel = false; paint();
      await wait(340); leaf.remove();
    } else { spread = ns; side = nside; finishing = false; paint(); }
    if (still()) prefs.set("open", { id, spread });
  }

  // ---------- the flight ----------
  function bigBook(b) {
    const { pw, ph } = size(), T = Math.max(26, Math.min(70, (covers.pagesOf(b) || 300) / 12));
    return `<div class="fly" style="--W:${pw}px;--H:${ph}px;--T:${T}px;${covers.paint(b)}">
      <div class="f3 front"><div class="cov">${covers.front(b)}</div></div><div class="f3 inside"></div>
      <div class="f3 back"></div><div class="f3 spine">${covers.spine(b)}</div><div class="f3 edge"></div><div class="f3 top"></div><div class="f3 bottom"></div></div>`;
  }

  async function open(bid, fromEl, { page = 0, instant = false } = {}) {
    const b = library.get(bid);
    if (!b) return;
    id = bid; spread = page; side = 0; finishing = false; confirmDel = false;
    returnFocus = fromEl || document.activeElement;
    stage.innerHTML = "";
    if (!dlg.open) dlg.showModal();
    prefs.set("open", { id, spread });
    clearInterval(tick); tick = setInterval(() => { const c = stage.querySelector(".clock"); if (c) c.textContent = clock(timer.elapsed()); }, 1000);
    if (instant || calm() || !fromEl) { dlg.classList.add("opened"); paint(); return; }
    dlg.classList.remove("opened");
    sound.play("slide");
    stage.insertAdjacentHTML("beforeend", bigBook(b));
    const fly = stage.querySelector(".fly"), { pw, ph } = size();
    const r = fromEl.getBoundingClientRect();
    const cx = innerWidth / 2, cy = innerHeight / 2, s = r.height / ph;
    const from = `translate(${r.left + r.width / 2 - cx}px, ${r.top + r.height / 2 - cy}px) scale(${s}) rotateY(90deg)`;
    fromEl.classList.add("gone");
    const a1 = fly.animate([{ transform: from }, { transform: `translate(0,-20px) scale(1.04) rotateY(30deg) rotateX(8deg)`, offset: .6 }, { transform: "translate(0,0) scale(1) rotateY(0deg)" }],
      { duration: 900, easing: "cubic-bezier(.2,.7,.2,1)", fill: "forwards" });
    await a1.finished;
    sound.play("open");
    fly.classList.add("opening");
    fly.animate([{ transform: "translateX(0)" }, { transform: `translateX(${narrow() ? 0 : pw / 2}px)` }], { duration: 700, easing: "ease-in-out", fill: "forwards" });
    await wait(700);
    dlg.classList.add("opened");
    paint();
    fly.remove();
    fromEl.classList.remove("gone");
  }

  async function close() {
    if (!dlg.open) return;
    const b = book(), anchor = b && anchorFor(b.id);
    clearInterval(tick);
    prefs.remove("open");
    sound.play("close");
    if (b && anchor && !calm()) {
      stage.querySelector(".spread")?.remove();
      stage.insertAdjacentHTML("beforeend", bigBook(b));
      const fly = stage.querySelector(".fly"), { ph } = size(), r = anchor.getBoundingClientRect();
      const to = `translate(${r.left + r.width / 2 - innerWidth / 2}px, ${r.top + r.height / 2 - innerHeight / 2}px) scale(${r.height / ph}) rotateY(90deg)`;
      dlg.classList.remove("opened");
      anchor.classList.add("gone");
      await fly.animate([{ transform: "scale(1) rotateY(0)" }, { transform: to }], { duration: 650, easing: "cubic-bezier(.5,0,.3,1)", fill: "forwards" }).finished;
      anchor.classList.remove("gone");
      anchor.classList.add("glow"); setTimeout(() => anchor.classList.remove("glow"), 1600);
      sound.play("thud");
    }
    id = null;
    dlg.close();
    stage.innerHTML = "";
    returnFocus?.focus?.({ preventScroll: true });
  }

  // ---------- events ----------
  const act = (a, payload) => { const r = library.act(a, id, payload); if (r.message) toast(r.message, r.ok); return r; };
  dlg.addEventListener("cancel", e => { e.preventDefault(); close(); });
  dlg.addEventListener("stars", e => {
    const kind = e.target.dataset.rk;
    if (kind === "book") return act("rate", { rating: e.detail });
    if (kind === "fin") { finRating = e.detail || 0; e.target.outerHTML = stars(finRating, "fin"); stage.querySelector('[data-rk="fin"]')?.focus(); }
  });
  dlg.addEventListener("click", e => {
    if (e.target === dlg || e.target === stage) return close();
    const t = e.target.closest("button,a");
    if (!t) return;
    const d = t.dataset, b = book();
    if (d.r === "close") return close();
    if (d.turn) return turn(+d.turn);
    if (d.go != null) return turn(0, +d.go, +d.leaf || 0);
    if (d.act) {
      const r = act(d.act, d.copy ? { copy: d.copy } : undefined);
      if (d.act === "start" && r.ok) turn(0, 1);
      return;
    }
    if (d.react) return act("react", { reaction: d.react });
    if (d.step) return act("log", { delta: +d.step });
    if (d.unread) return act("dropRead", { index: +d.unread });
    if (d.unquote) return act("unquote", { index: +d.unquote });
    if (d.kin) { sound.play("slide"); id = d.kin; spread = 0; side = 0; finishing = false; paint(); return; }
    if (d.freact) { finReact = finReact === d.freact ? null : d.freact; stage.querySelectorAll("[data-freact]").forEach(x => x.setAttribute("aria-pressed", x.dataset.freact === finReact)); return; }
    if (d.r === "finish") { finishing = true; finRating = b.rating || 0; finReact = b.reaction || null; if (spread !== 0) turn(0, 0); else paint(); return; }
    if (d.r === "cancel-finish") { finishing = false; paint(); return; }
    if (d.r === "light") { timer.start(id); sound.play("stamp"); toast("Candle lit. Read well.", true); paint(); return; }
    if (d.r === "snuff") { const f = stage.querySelector("[data-r=snuff-form]"); f.hidden = false; f.querySelector("input").select(); return; }
    if (d.r === "delete") {
      if (!confirmDel) { confirmDel = true; paint(); return; }
      const r = library.act("delete", id); toast(r.message, true); confirmDel = false; id = null; dlg.close(); stage.innerHTML = ""; return;
    }
  });
  dlg.addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target, r = f.dataset.r, b = book();
    if (r === "log-form") act("log", { page: +f.querySelector("input").value || 0 });
    if (r === "snuff-form") { const s = timer.stop(); if (s) act("session", { minutes: s.minutes, toPage: +f.querySelector("input").value }); }
    if (r === "quote-form") { act("quote", { text: f.querySelector("#qt").value, page: +f.querySelector("#qp").value || null }); }
    if (r === "read-form") {
      const v = k => f.querySelector(k).value, date = finishDate(v("#r-fy"), v("#r-fm"));
      if (!date) { toast("Pick the year you finished it.", false); return f.querySelector("#r-fy").focus(); }
      act("addRead", { date, rating: +v("#r-st") || null });
    }
    if (r === "edit-form") {
      const v = k => f.querySelector(k).value.trim(), num = k => { const n = parseInt(v(k), 10); return isNaN(n) ? null : n; };
      const fields = { title: v("#e-t"), author: v("#e-a"), series: v("#e-s") || null, seriesIndex: v("#e-n") || null, year: num("#e-y"), pages: num("#e-p"), category: f.querySelector("#e-c").value };
      if (f.querySelector("#e-fy")) {
        fields.finishedDate = finishDate(v("#e-fy"), v("#e-fm"), b.finishedDate);
      }
      const typed = v("#e-i"), isbn = isbn13(typed);
      if (typed && !isbn) { toast("That ISBN isn't right. Check the numbers, or leave it empty.", false); return f.querySelector("#e-i").focus(); }
      if (isbn !== bookId(b)) fields.isbns = isbn ? [isbn] : [];
      act("edit", fields);
    }
    if (r === "finish-form") {
      const rating = finRating || b.rating, reaction = finReact, thoughts = f.querySelector("#fin-line").value.trim();
      finishing = false;
      if (timer.running()?.id === id) { const s = timer.stop(); library.act("session", id, { minutes: s.minutes }); }
      act("finish", { rating, reaction, thoughts });
      sound.play("stamp");
      const st = stage.querySelector(".stamp");
      st?.classList.add("thump");
      await wait(1600);
      close();
    }
  });
  dlg.addEventListener("focusout", e => { if (e.target.dataset?.r === "marg") { const b = book(); const v = e.target.value.trim() || null; if (b && v !== (b.thoughts || null)) act("note", { thoughts: v }); } });
  dlg.addEventListener("keydown", e => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.key === "ArrowRight") turn(1);
    if (e.key === "ArrowLeft") turn(-1);
  });
  library.subscribe(() => { if (dlg.open && dlg.classList.contains("opened") && !document.activeElement?.matches?.("textarea")) paint(); });
  addEventListener("resize", () => { if (dlg.open && dlg.classList.contains("opened")) paint(); });

  return { open, close, current: () => id };
}
