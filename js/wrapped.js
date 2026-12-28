// Your year in books: a story of cards about one year's reading, each card in one of the app's rooms.
// Interface: yearIn(books, year) -> the year's figures (plain data, tested in tests/wrapped.test.mjs);
//            cards(stats, { brand, name }) -> [{ room, label, html }]   the story, one card per figure worth telling;
//              with a name (profile.js), the first card and the share card say whose year it is;
//              with a brand (the app's name) it ends on a card saying where it was made, for posting.
// Every card fits a 9:16 frame however much you read: past what fits, rows close up, and the rest is counted ("+4", "and 6 more").
// Big figures carry data-count="<number>", so a video can count them up.
// Covers are lettered cloth only, so a card can be shared anywhere.
import { clothOf } from "./covers.js?v=0f378cb74b";
import { finishedOn, finishedIn, settled, MONTHS } from "./library.js?v=0f378cb74b";
import { entry as nameEntry } from "./name.js?v=0f378cb74b";

import { whose } from "./profile.js?v=0f378cb74b";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const short = t => String(t ?? "").split(/\s*[:(]\s*|\s+-\s+/)[0];
const n0 = n => Math.round(n).toLocaleString("en-GB");
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const word = n => WORDS[n] ?? n0(n);
const Word = n => { const w = word(n); return w[0].toUpperCase() + w.slice(1); };
const plural = (n, one, many = one + "s") => `${word(n)} ${n === 1 ? one : many}`;
const CM_PER_PAGE = 0.0067; // a 300-page paperback is about 2 cm thick

const lastTouched = b => [b.startedDate, ...(b.progressLog || []).map(p => p.date)].filter(Boolean).sort().pop() || "";

export function yearIn(books, year) {
  books = books.map(settled);
  // which books count, and when, is the library's rule (finishedIn), so this year matches the year panel and the diary
  const fin = finishedIn(books, year).books
    .map(b => ({ ...b, done: finishedOn(b), pages: +b.pages || 0, rating: b.rating == null ? null : +b.rating, idx: b.seriesIndex == null ? null : +b.seriesIndex }));
  const pages = fin.reduce((s, b) => s + b.pages, 0);
  const group = key => { const m = new Map(); for (const b of fin) { const k = key(b); if (k) { if (!m.has(k)) m.set(k, []); m.get(k).push(b); } } return [...m].map(([name, list]) => ({ name, books: list, n: list.length, pages: list.reduce((s, b) => s + b.pages, 0) })).sort((a, b) => b.n - a.n || b.pages - a.pages); };
  const authors = group(b => b.author), genres = group(b => b.category || "Other"), series = group(b => b.series);
  const months = MONTHS.map((name, i) => ({ name, books: fin.filter(b => +b.done.slice(5, 7) === i + 1) }));
  const dated = fin.filter(b => /^\d{4}-\d\d/.test(b.done));
  const busiest = dated.length ? months.reduce((a, m) => (m.books.length > a.books.length ? m : a)) : null;
  const rated = fin.filter(b => b.rating != null);
  const top = rated.length ? Math.max(...rated.map(b => b.rating)) : null, low = rated.length ? Math.min(...rated.map(b => b.rating)) : null;
  const byPages = fin.filter(b => b.pages).sort((a, b) => b.pages - a.pages);
  // a run: books of one series read in their own order
  const run = series.map(s => ({ ...s, books: s.books.filter(b => b.idx != null) }))
    .filter(s => s.books.length >= 2 && s.books.every((b, i, a) => !i || b.idx > a[i - 1].idx)).sort((a, b) => b.books.length - a.books.length)[0] || null;
  const written = fin.filter(b => b.year != null).sort((a, b) => a.year - b.year);
  // still reading: books on the go, most recently touched first, with how far in
  const reading = books.filter(b => b.status === "reading").map(b => {
    const pages = +b.pages || 0, page = Math.max(0, +b.currentPage || 0);
    return { ...b, pages, page, share: pages ? Math.min(1, page / pages) : null, touched: lastTouched(b) };
  }).sort((a, b) => b.touched.localeCompare(a.touched));
  return {
    year: +year, books: fin, n: fin.length, pages, cm: pages * CM_PER_PAGE, everyWeeks: fin.length ? 52 / fin.length : null,
    authors, genres, series, months, busiest: busiest && busiest.books.length > 1 ? busiest : null,
    rated, top, low, best: rated.filter(b => b.rating === top), worst: low != null && low < top ? rated.filter(b => b.rating === low) : [],
    avg: rated.length ? rated.reduce((s, b) => s + b.rating, 0) / rated.length : null,
    longest: byPages[0] || null, shortest: byPages.length > 1 ? byPages[byPages.length - 1] : null,
    run, oldest: written[0] || null, newest: written[written.length - 1] || null, reading,
  };
}

// ---- pieces the cards share ----
const cloth = b => clothOf(b.category);
const spine = (b, max, i) => `<i class="w-sp" style="--c:${cloth(b)};--h:${Math.max(42, Math.round((100 * (b.pages || max / 2)) / max))}%;--w:${(1 + Math.sqrt(b.pages || 300) / 9).toFixed(2)};--d:${i}"><span>${esc(short(b.title))}</span></i>`;
const cover = (b, i) => `<div class="w-cv" style="--c:${cloth(b)};--d:${i}"><b>${esc(short(b.title))}</b><small>${esc(b.author)}</small></div>`;
const stars = r => { let s = ""; for (let i = 1; i <= 5; i++) s += `<i class="st" style="--f:${Math.max(0, Math.min(1, r - i + 1))}"></i>`; return `<span class="sts" aria-label="${r} stars">${s}</span>`; };
const runText = r => { const ix = r.books.map(b => b.idx); return `${esc(r.name)}, books ${ix[0]} to ${ix[ix.length - 1]}, in order`; };

const count = n => `data-count="${n}"`;
export function cards(s, { brand = null, name = "" } = {}) {
  const own = other => `${esc(whose(name, other))} year<br>in books`, long = name.length > 9 ? ` class="w-long${name.length > 15 ? " w-longer" : ""}"` : "";
  const out = [], Y = s.year;
  if (!s.n) return [{ room: "library", html: `<div class="c-open"><p class="kick">${Y}</p><h1>No books finished in ${Y} yet</h1><p class="sub">Mark a book as finished and its card will start here.</p></div>` }];
  const max = Math.max(...s.books.map(b => b.pages || 0), 1);
  const gap = most => `--g:${Math.min(most, 30 / s.n).toFixed(2)}`; // between spines or bars: closes up in a big year

  // 1. the shelf: library room
  out.push({ room: "library", label: "Your year in books", html: `<div class="c-open">
    <p class="kick">Twenty ${esc(String(Y).slice(2) === "26" ? "twenty-six" : String(Y).slice(2))}</p>
    <h1${long}>${own("Your")}</h1>
    <div class="shelf${s.n > 32 ? " w-thin" : ""}" style="${gap(.9)}">${s.books.map((b, i) => spine(b, max, i)).join("")}</div>
    <p class="sub">${Word(s.n)} ${s.n === 1 ? "book" : "books"}, read and shelved.</p></div>` });

  // 2. the pile: stack room
  // each book's thickness by its pages; the whole pile kept to about 30 units (57% of the card's width), so it always fits
  const raw = b => Math.max(1.2, (b.pages / max) * 9), fit = Math.min(1, 30 / s.books.reduce((t, b) => t + raw(b), 0));
  const thick = b => raw(b) * fit;
  out.push({ room: "stack", label: "The pile", html: `<div class="c-pile">
    <h2><span class="big${s.n > 99 ? " w-3" : ""}" ${count(s.n)}>${s.n}</span><span class="unit">${s.n === 1 ? "book" : "books"}</span></h2>
    <p class="w-pg"><b ${count(s.pages)}>${n0(s.pages)}</b> pages</p>
    <div class="w-pile" data-st>${[...s.books].reverse().map((b, i) => `<i style="--c:${cloth(b)};--t:${thick(b).toFixed(2)};--x:${((i * 37) % 11) - 5}">${thick(b) >= 1.7 ? `<span>${esc(short(b.title))}</span>` : ""}</i>`).join("")}</div>
    <p class="sub">Stacked up, about ${Math.round(s.cm)} cm of paper.${s.everyWeeks ? ` A book every ${s.everyWeeks < 1.5 ? "week" : Math.round(s.everyWeeks) + " weeks"}.` : ""}</p></div>` });

  // 3. month by month: sky room, timeline
  const runIds = new Set((s.run?.books || []).map(b => b.id));
  // about 34 letters fit a line; when the months need more lines than the card has, each keeps to one, with the rest counted
  const chars = bs => bs.reduce((n, b) => n + short(b.title).length + 2, 0);
  const tight = s.months.reduce((n, m) => n + Math.max(1, Math.ceil(chars(m.books) / 34)), 0) > 16;
  const oneLine = bs => { let k = bs.length; while (k > 1 && chars(bs.slice(0, k)) + (k < bs.length ? 4 : 0) > 34) k--; return k; };
  const rows = s.months.map(m => {
    const shown = tight ? m.books.slice(0, oneLine(m.books)) : m.books, more = m.books.length - shown.length;
    return `<li${m.books.length ? "" : ' class="empty"'}><span class="w-mo">${m.name.slice(0, 3)}</span><span class="bk">${shown.map(b =>
      `<em${runIds.has(b.id) ? ' class="w-star"' : ""}>${esc(short(b.title))}</em>`).join("")}${more ? `<small>+${more}</small>` : ""}</span></li>`;
  }).join("");
  const line = runIds.size > 1 ? `<svg class="const" aria-hidden="true"><polyline points=""/></svg>` : ""; // joined up by the page once laid out
  out.push({ room: "sky", label: "Month by month", html: `<div class="c-time"><h2>Month by month</h2><ol class="rail${tight ? " tight" : ""}" data-st>${rows}</ol>${line}
    <p class="sub">${s.run ? runText(s.run) + "." : s.busiest ? `${s.busiest.name} was your busiest month, with ${plural(s.busiest.books.length, "book")}.` : `Your reading, spread across the year.`}</p></div>` });

  // 4. your author: catalogue room, an index card
  const a = s.authors[0];
  if (a && (a.n > 1 || s.authors.length === 1)) {
    const [first, ...rest] = String(a.name).split(" ").reverse();
    out.push({ room: "catalogue", label: "Your author", html: `<div class="c-card"><h2>Your author</h2><div class="icard">
      <p class="who">${esc(first.toUpperCase())}, ${esc(rest.reverse().join(" "))}</p>
      <p class="ln">${Word(a.n)} ${a.n === 1 ? "book" : "books"} in ${Y}</p>
      <p class="ln">${n0(a.pages)} pages, ${Math.round((100 * a.pages) / (s.pages || 1))}% of all</p>
      <ol data-st>${a.books.slice(0, a.n > 12 ? 11 : 12).map(b => `<li>${esc(short(b.title))}${b.idx != null ? ` <span>(${b.idx})</span>` : ""}</li>`).join("")}${a.n > 12 ? `<li>and ${word(a.n - 11)} more</li>` : ""}</ol>
      <span class="stamp">Most read</span><i class="hole"></i></div></div>` });
  }

  // 5. what you read: covers grid, genre bar
  // covers: 4 across, then 5 and 6 as the year grows; past 30, the 29 you rated highest and a count of the rest
  const g = s.genres[0], across = s.n <= 12 ? 4 : s.n <= 20 ? 5 : 6, byGenre = s.genres.flatMap(x => x.books);
  const best29 = s.n > 30 ? new Set([...byGenre].sort((x, y) => (y.rating ?? 0) - (x.rating ?? 0)).slice(0, 29)) : null;
  const shown = best29 ? byGenre.filter(b => best29.has(b)) : byGenre;
  const keys = s.genres.length > 7 ? s.genres.slice(0, 6) : s.genres, others = s.genres.slice(keys.length).reduce((n, x) => n + x.n, 0);
  out.push({ room: "paper", label: "What you read", html: `<div class="c-covers">
    <h2>${s.genres.length === 1 ? `All ${esc(g.name)}` : `${esc(g.name)} took ${g.n} of ${s.n}`}</h2>
    <div class="grid" style="--n:${across}">${shown.map(cover).join("")}${best29 ? `<div class="w-rest" style="--d:29"><b>+${s.n - 29}</b></div>` : ""}</div>
    <div class="bar" data-st>${s.genres.map(x => `<i style="--c:${clothOf(x.name)};flex:${x.n}"></i>`).join("")}</div>
    <ul class="key">${keys.map(x => `<li style="--c:${clothOf(x.name)}">${esc(x.name)} <b>${x.n}</b></li>`).join("")}${others ? `<li class="w-others">Other shelves <b>${others}</b></li>` : ""}</ul></div>` });

  // 6. your stars: index list, stack room in the dark
  if (s.rated.length) {
    const sameSeries = s.best.length > 1 && s.best.every(b => b.series && b.series === s.best[0].series);
    const sameAuthor = s.best.length > 1 && s.best.every(b => b.author === s.best[0].author);
    const said = s.best.length === 1 ? `${esc(short(s.best[0].title))} got your top mark.`
      : `${Word(s.best.length)} ${s.top === 5 ? "five-star" : "top-rated"} reads${sameSeries ? `, all ${esc(s.best[0].series)}` : sameAuthor ? `, all ${esc(s.best[0].author)}` : ""}.`;
    // up to 8 rows with authors; more, and the rows close up without them; past 12, the top 10 and the bottom 2
    const all = [...s.rated].sort((x, y) => y.rating - x.rating), many = all.length > 12;
    const rows = many ? [...all.slice(0, 10), null, ...all.slice(-2)] : all;
    const row = (b, i) => b ? `<li style="--d:${i}"><span class="t">${esc(short(b.title))}${all.length > 8 ? "" : `<small>${esc(b.author)}</small>`}</span>${stars(b.rating)}</li>` : `<li class="w-more" style="--d:${i}">and ${word(all.length - 12)} more</li>`;
    out.push({ room: "dark", label: "Your stars", html: `<div class="c-stars${all.length > 8 ? " dense" : ""}"><h2>Your stars</h2>
      <ol class="idx" data-st>${rows.map(row).join("")}</ol>
      <p class="sub">${said}${s.worst.length ? ` ${esc(short(s.worst[0].title))} didn't land.` : ""}</p></div>` });
  }

  // 7. the doorstopper: longest against shortest
  if (s.longest && s.shortest && s.longest.pages > s.shortest.pages) {
    const times = s.longest.pages / s.shortest.pages;
    const lie = b => `<div class="row"><i class="w-sp big" style="--c:${cloth(b)};--w:${(b.pages / max) * 100}">${b.pages / max > 0.35 ? `<span>${esc(short(b.title))}</span>` : ""}</i><small>${esc(short(b.title))}, ${n0(b.pages)} pages</small></div>`;
    out.push({ room: "library", label: "The doorstopper", html: `<div class="c-door"><h2>The doorstopper</h2>
      <p class="fig"><b ${count(s.longest.pages)}>${n0(s.longest.pages)}</b> pages</p>
      <div class="pair">${lie(s.longest)}${lie(s.shortest)}</div>
      <p class="sub">${esc(short(s.longest.title))} was your longest, ${times >= 2 ? `${word(Math.round(times))} times ${esc(short(s.shortest.title))}` : `just ahead of ${esc(short(s.shortest.title))}`}.</p></div>` });
  }

  // 8. still reading: the books not finished yet, by candle
  if (s.reading.length) {
    const r = s.reading.slice(0, 4), more = s.reading.length - r.length;
    const how = b => b.share == null ? (b.page ? `page ${n0(b.page)}` : "just started")
      : b.share === 0 ? "just started" : `${Math.round(b.share * 100)}%, page ${n0(b.page)} of ${n0(b.pages)}`;
    out.push({ room: "candle", label: "Still reading", html: `<div class="c-now"><h2>By candlelight,<br>still</h2>
      <ul class="now">${r.map((b, i) => `<li style="--d:${i}">${cover(b, i)}<div class="w-nw"><b>${esc(short(b.title))}</b><small>${esc(b.author)}</small>
        <span class="w-pg2"><i style="--p:${b.share ?? 0}"></i></span><em>${how(b)}</em></div></li>`).join("")}</ul>
      <p class="sub">${Word(s.reading.length)} ${s.reading.length === 1 ? "book" : "books"} on the go${more ? `, ${word(more)} not shown` : ""}. They carry over into ${Y + 1}.</p></div>` });
  }

  // 9. the share card: riso
  const facts = [[n0(s.n), s.n === 1 ? "book" : "books"], [n0(s.pages), "pages"]];
  if (a) facts.push([esc(a.name), "most read"]);
  facts.push([esc(g.name), "most read genre"]);
  if (s.best.length && s.top != null) facts.push([`${s.best.length}`, s.top === 5 ? "five-star reads" : "top-rated reads"]);
  if (s.busiest) facts.push([s.busiest.name, "busiest month"]);
  out.push({ room: "riso", label: "Your year, on one card", html: `<div class="c-riso"><p class="w-yr">${Y}</p><h2${long}>${own("My")}</h2>
    <dl>${facts.map(([v, k]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
    <div class="strip" data-st style="${gap(1.4)}">${s.books.map(b => `<i style="--h:${Math.max(40, (100 * (b.pages || max / 2)) / max)}%"></i>`).join("")}</div></div>` });
  if (brand) out.push({ room: "dictionary", label: "Made with " + brand, html: `<div class="c-brand">${nameEntry()}
    <p class="sub">Made with ${esc(brand)}. Link in bio.</p></div>` });
  return out;
}
