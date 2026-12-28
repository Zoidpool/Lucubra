// The "Bring your library" sheet: choose an export file (Goodreads, StoryGraph, LibraryThing, Libib or a spreadsheet),
// see what it holds, import it in one step. Or start from a few starter lists (starters.js): their books go on your
// wishlist, a shelf per list, so a new library isn't empty.
// The same button takes a library downloaded from Lucubra (backup.js) and puts it back.
// Interface: createImporter({ library, toast, onDone, onDownload, remember }) -> { render(el) }
//   lastCopy() is the day a copy was last downloaded; onDownload() saves a copy of the library as it is now; remember(records, { over }) is source.js's.
//   render draws the sheet into el; the file is read in this browser (exports.js) and never sent anywhere.
//   Importing is one library.act("import"), so one Undo takes it all back. onDone(result) runs after an import.
import { readExport } from "./exports.js?v=e641803c3d";
import { readBackup } from "./backup.js?v=e641803c3d";
import { STATUS, fmtFinished, dayDiff, today, ownedLine } from "./library.js?v=e641803c3d";
import { STARTERS, starterBooks } from "./starters.js?v=e641803c3d";
import { HERE } from "./native.js?v=e641803c3d";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const n0 = n => n.toLocaleString("en-GB");
const books = n => `${n0(n)} book${n === 1 ? "" : "s"}`;

export function createImporter({ library, toast, onDone, onDownload = null, remember = null, lastCopy = null }) {
  let read = null, name = "", fill = true; // what the chosen file held, its name, and whether to fill in what your copies miss
  let copy = null, mode = "add"; // a downloaded library, and how to put it back: "add" what's missing, or "replace" everything
  const picked = new Set(); // the starter lists chosen

  function render(el) {
    const dry = read && read.books.length ? library.act("import", null, { books: read.books, dry: true }) : null;
    const gapsList = dry?.gaps || [], go = (dry?.added || 0) + (fill ? gapsList.length : 0);
    const gapText = g => [g.finishedDate ? `finished ${fmtFinished(g.finishedDate)}` : "", g.rating ? `${g.rating} star${g.rating > 1 ? "s" : ""}` : "", g.reads ? `${g.reads.length} more read${g.reads.length > 1 ? "s" : ""}: ${g.reads.map(r => fmtFinished(r.finished, "plain")).join(", ")}` : "", g.copies ? `owned: ${ownedLine(g)}` : ""].filter(Boolean).join(", ");
    const counts = dry?.ok ? Object.entries(dry.books.reduce((m, b) => ((m[b.status] = (m[b.status] || 0) + 1), m), {})) : [];
    const shelves = dry?.ok ? [...new Set(dry.books.map(b => b.category))] : [];
    el.innerHTML = `<div class="im-head"><h2>Bring your library</h2>
        <p>Export your books from the site you use, or take a copy you downloaded from Lucubra, then choose the file here. It's read in ${HERE} and isn't sent anywhere.</p>
        <details class="im-how"><summary>Where to find the file</summary><ul>
          <li><b>A copy you downloaded from Lucubra:</b> the my-library file, usually in your Downloads folder. Everything comes back: stars, dates, notes and shelves.</li>
          <li><b>Goodreads:</b> My Books, then Import and export (bottom left), then Export library.</li>
          <li><b>StoryGraph:</b> your profile picture, Manage account, then Export StoryGraph library.</li>
          <li><b>LibraryThing:</b> More, then Import/Export, then Export as CSV or tab-delimited.</li>
          <li><b>Libib:</b> Settings, then Export your library.</li>
          <li><b>Anywhere else:</b> any spreadsheet saved as CSV with a Title and an Author column. Status, rating, date finished, pages and ISBN are read if they're there.</li>
        </ul></details></div>
      <label class="btn ink im-pick">${read || copy ? "Choose a different file" : "Choose the file"}<input type="file" accept=".csv,.tsv,.txt,.json,text/csv,text/tab-separated-values,application/json" hidden data-im-file></label>
      ${library.all().length && onDownload && !copy ? `<p class="im-down"><button type="button" class="lnk" data-im-down>Download a copy of my library</button> <span class="hint">${copied()}</span></p>` : ""}
      ${copy ? restoring() : ""}
      ${read ? `<div class="im-sum">
        <p class="im-file">${esc(name)}${read.site ? ` <small>· read as ${esc(read.site)}</small>` : ""}</p>
        ${dry?.ok ? `<h3>${dry.added ? `${books(dry.added)} to add` : "No new books"}</h3>
          ${counts.length ? `<ul class="im-counts">${counts.map(([s, n]) => `<li><b>${n0(n)}</b> ${esc(STATUS[s] || s)}</li>`).join("")}</ul>
          <p class="hint">Shelves: ${shelves.slice(0, 12).map(esc).join(", ")}${shelves.length > 12 ? `, and ${shelves.length - 12} more` : ""}.</p>` : ""}
          ${dry.added ? `<details class="im-list"><summary>See them</summary><ul>${dry.books.map(b => `<li>${esc(b.title)} <small>${esc(b.author)}</small></li>`).join("")}</ul></details>` : ""}
          ${dry.already ? `<p class="hint">${dry.already === 1 ? "One book you already have stays" : `${books(dry.already)} you already have stay`} as you have ${dry.already === 1 ? "it" : "them"}${gapsList.length ? ", except for what's missing below" : ""}.</p>` : ""}
          ${gapsList.length ? `<label class="im-fill"><input type="checkbox" data-im-fill${fill ? " checked" : ""}> Fill in what ${gapsList.length === 1 ? "one of your books is" : `${n0(gapsList.length)} of your books are`} missing</label>
            <ul class="im-gaps">${gapsList.map(g => `<li>${esc(g.title)} <small>${esc(gapText(g))}</small></li>`).join("")}</ul>
            <p class="hint">Only empty spaces are filled: a finish date where yours has none, stars where you gave none, the copy you own where none is marked. Nothing you set is changed.</p>` : ""}`
          : `<h3>Nothing to add</h3><p class="hint">${esc(dry?.message || read.problems[0]?.why || "That file had no books in it.")}</p>`}
        ${read.problems.length && read.books.length ? `<p class="hint">${n0(read.problems.length)} row${read.problems.length === 1 ? "" : "s"} had no title or author and will be left out.</p>` : ""}
        ${dry?.ok && go ? `<div class="row"><button type="button" class="btn ink" data-im-go>${dry.added ? `Import ${books(dry.added)}` : `Fill in ${books(gapsList.length)}`}${dry.added && fill && gapsList.length ? ` and fill in ${n0(gapsList.length)}` : ""}</button><span class="hint">One Undo takes it all back.</span></div>` : ""}
      </div>` : ""}
      ${starters()}`;
    el.querySelectorAll("[data-st]").forEach(b => (b.onclick = () => { const id = b.dataset.st; picked.has(id) ? picked.delete(id) : picked.add(id); render(el); }));
    const stGo = el.querySelector("[data-st-go]");
    if (stGo) stGo.onclick = () => {
      const r = library.act("import", null, { books: starterBooks([...picked]) });
      toast(r.ok ? `${r.message} to your wishlist` : r.message, r.ok);
      if (r.ok) { picked.clear(); onDone?.(r); }
    };
    el.querySelector("[data-im-file]").onchange = async e => {
      const f = e.target.files?.[0]; if (!f) return;
      const text = await f.text();
      name = f.name; copy = readBackup(text); read = copy ? null : readExport(text);
      mode = "add"; render(el);
    };
    el.querySelectorAll("[data-im-down]").forEach(b => (b.onclick = () => { onDownload(); render(el); }));
    el.querySelectorAll("[data-im-mode]").forEach(r => (r.onchange = () => { mode = r.value; render(el); el.querySelector(`[data-im-mode][value="${mode}"]`)?.focus(); }));
    const back = el.querySelector("[data-im-back]");
    if (back) back.onclick = () => {
      const how = library.all().length ? mode : "replace";
      const r = library.act("restore", null, { books: copy.books, mode: how });
      if (r.ok) { remember?.(copy.records, { over: how === "replace" }); library.flush(); } // kept at once, not in a moment
      toast(r.message, r.ok);
      if (r.ok) { const { name } = copy; copy = null; onDone?.({ ...r, restored: true, name }); }
    };
    const box = el.querySelector("[data-im-fill]");
    if (box) box.onchange = () => { fill = box.checked; render(el); };
    const goBtn = el.querySelector("[data-im-go]");
    if (goBtn) goBtn.onclick = () => {
      const r = library.act("import", null, { books: read.books, fill });
      toast(r.message, r.ok);
      if (r.ok) { read = null; onDone?.(r); }
    };
  }
  // the library lives in this browser only, so the sheet says how old your last copy is
  function copied() {
    const day = lastCopy?.(), n = day ? dayDiff(day, today()) : null;
    return `It's kept in ${HERE} only. ` + (day ? `Your last copy is from ${n <= 0 ? "today" : n === 1 ? "yesterday" : fmtFinished(day)}.` : "You haven't downloaded a copy yet.");
  }

  // a downloaded copy: into an empty library it goes straight back; otherwise you choose between adding what's missing and going back
  function restoring() {
    const top = `<div class="im-sum"><p class="im-file">${esc(name)}${copy.saved ? ` <small>· downloaded ${esc(new Date(copy.saved).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }))}</small>` : ""}</p>`;
    if (!copy.ok) return `${top}<h3>This file can't be restored</h3><p class="hint">${esc(copy.why)}</p></div>`;
    const dry = library.act("restore", null, { books: copy.books, dry: true }), empty = !library.all().length;
    const left = copy.left ? `<p class="hint">${books(copy.left)} in the file had no title or author and will be left out.</p>` : "";
    if (dry.same) return `${top}<h3>Nothing to restore</h3><p class="hint">Your library already matches this copy.</p></div>`;
    const list = (label, bs) => (bs.length ? `<details class="im-list"><summary>${label}</summary><ul>${bs.map(b => `<li>${esc(b.title)} <small>${esc(b.author)}</small></li>`).join("")}</ul></details>` : "");
    const go = label => `<div class="row"><button type="button" class="btn ink" data-im-back>${label}</button><span class="hint">Undo works until you close the page.</span></div>`;
    if (empty) {
      const counts = Object.entries(copy.books.reduce((m, b) => ((m[b.status] = (m[b.status] || 0) + 1), m), {}));
      return `${top}<h3>${books(copy.books.length)} to restore</h3>
        <ul class="im-counts">${counts.map(([s, n]) => `<li><b>${n0(n)}</b> ${esc(STATUS[s])}</li>`).join("")}</ul>${left}${go(`Restore ${books(copy.books.length)}`)}</div>`;
    }
    const pick = (v, title, text) => `<label class="im-mode"><input type="radio" name="im-mode" value="${v}" data-im-mode${mode === v ? " checked" : ""}> <span><b>${title}</b><small>${text}</small></span></label>`;
    return `${top}<h3>${books(copy.books.length)} in this copy</h3>${left}
      <div role="radiogroup" aria-label="How to restore">
      ${pick("add", "Add the books I'm missing", `${dry.added ? `${books(dry.added)} to add.` : "You already have every book in this copy."} The ones you have stay as they are now.`)}
      ${pick("replace", "Go back to this copy", `Your library becomes this copy. Changes made since then are lost${dry.gone ? `, and ${books(dry.gone)} not in it ${dry.gone === 1 ? "is" : "are"} removed` : ""}.`)}</div>
      ${mode === "add" ? list("See them", dry.books) + (dry.added ? go(`Add ${books(dry.added)}`) : "")
        : `${list("See what is removed", dry.lost)}${onDownload ? `<p class="hint">To be safe, <button type="button" class="lnk" data-im-down>download a copy of my library</button> as it is now first.</p>` : ""}${go("Go back to this copy")}`}</div>`;
  }

  // starter lists: pick any, see how many are new to you, add them to the wishlist in one step (one Undo)
  function starters() {
    const dry = picked.size ? library.act("import", null, { books: starterBooks([...picked]), dry: true }) : null;
    return `<div class="im-start"><h3>${library.all().length ? "Or add a starter list" : "Or start with a few lists"}</h3>
      <p class="hint">A dozen well-loved books of each kind, put on your wishlist to look through. Pick as many as you like.</p>
      <div class="st-lists">${STARTERS.map(l => `<button type="button" class="st-list" data-st="${l.id}" aria-pressed="${picked.has(l.id)}">
        <b>${esc(l.name)}</b><small>${esc(l.blurb)}</small></button>`).join("")}</div>
      ${dry ? `<div class="row">${dry.added ? `<button type="button" class="btn ink" data-st-go>Add ${books(dry.added)} to my wishlist</button><span class="hint">${dry.already ? `${books(dry.already)} you already have stay as they are. ` : ""}One Undo takes it all back.</span>`
        : `<span class="hint">You already have every book on ${picked.size === 1 ? "that list" : "those lists"}.</span>`}</div>` : ""}
    </div>`;
  }
  return { render };
}
