// Triage: go through a pile one book at a time and decide where each goes.
// Interface: createTriage({ library, covers, tasteFor, sound, toast }) -> { open(ids) }
//   Right or → : Up next.  Left or ← : not for me.  Up or ↑ : already read.  Down or ↓ / Space : keep it where it is.
//   Drag the card and let go past the edge to decide. Every decision goes through library.act, so Undo works.
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const MOVES = {
  right: ["queue", "Up next"], left: ["dismiss", "Not for me"], up: ["markRead", "Already read"], down: [null, "Keep it"],
};

export function createTriage({ library, covers, tasteFor, sound, toast }) {
  const dlg = document.createElement("dialog");
  dlg.className = "triage";
  dlg.setAttribute("aria-label", "Sort the pile");
  dlg.tabIndex = -1;
  document.body.appendChild(dlg);
  let queue = [], i = 0, done = 0, history = [];

  const card = (b, k) => `<article class="card3 k${k}" data-id="${esc(b.id)}" style="${covers.paint(b)}">
    <div class="cv">${covers.front(b)}</div>
    <div class="ct"><h2>${esc(b.title)}</h2><p class="au">${esc(b.author)}</p>
      <p class="meta">${[b.category, covers.yearOf(b) != null ? (covers.yearOf(b) < 0 ? -covers.yearOf(b) + " BCE" : covers.yearOf(b)) : "", covers.pagesOf(b) ? covers.pagesOf(b) + " pages" : ""].filter(Boolean).map(esc).join(", ")}</p>
      <p class="why">${esc(tasteFor(b).why)}</p></div>
    <i class="stamp2 right">Up next</i><i class="stamp2 left">Not for me</i><i class="stamp2 up">Read it</i></article>`;

  function paint() {
    const left = queue.length - i;
    dlg.innerHTML = `<div class="tri">
      <header><p><b>${done}</b> sorted, <b>${Math.max(0, left)}</b> to go</p><div class="row"><button type="button" class="btn ghost" data-t="undo" ${history.length ? "" : "disabled"}>Undo</button><button type="button" class="btn ghost" data-t="close">Done</button></div></header>
      <div class="deck">${left > 0 ? queue.slice(i, i + 3).map((b, k) => card(b, k)).reverse().join("") : `<div class="fin"><h2>That's the pile sorted.</h2><p>${done} decision${done === 1 ? "" : "s"} made.</p><button type="button" class="btn ink" data-t="close">Back to the shelves</button></div>`}</div>
      <nav class="moves" aria-label="Where this book goes">
        <button type="button" data-move="left"><kbd>←</kbd>Not for me</button><button type="button" data-move="up"><kbd>↑</kbd>Already read</button>
        <button type="button" data-move="down"><kbd>↓</kbd>Keep it</button><button type="button" data-move="right"><kbd>→</kbd>Up next</button></nav></div>`;
    bindDrag();
    if (dlg.open && !dlg.contains(document.activeElement)) dlg.focus({ preventScroll: true });
  }

  async function decide(dir) {
    const b = queue[i]; if (!b) return;
    const [action] = MOVES[dir], el = dlg.querySelector(".card3.k0");
    if (action) { const r = library.act(action, b.id); if (!r.ok) return toast(r.message, false); history.push(true); } else history.push(false);
    done++; i++;
    sound.play(dir === "down" ? "slide" : dir === "up" ? "stamp" : "page");
    if (el && !calm()) {
      el.classList.add("go", dir);
      const to = { right: "translate(120vw, -4vh) rotate(24deg)", left: "translate(-120vw, -4vh) rotate(-24deg)", up: "translate(0, -120vh) rotate(-6deg)", down: "translate(0, 40vh) scale(.6)" }[dir];
      await el.animate([{ transform: el.style.transform || "none" }, { transform: to, opacity: dir === "down" ? 0 : 1 }], { duration: 420, easing: "cubic-bezier(.5,0,.6,1)", fill: "forwards" }).finished;
    }
    paint();
  }

  function bindDrag() {
    const el = dlg.querySelector(".card3.k0"); if (!el) return;
    let s = null;
    el.addEventListener("pointerdown", e => { s = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId); el.classList.add("held"); });
    el.addEventListener("pointermove", e => {
      if (!s) return;
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      el.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 18}deg)`;
      const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy < 0 ? "up" : "down";
      const far = Math.max(Math.abs(dx), Math.abs(dy)) > 110;
      el.dataset.lean = far ? dir : "";
    });
    const end = e => {
      if (!s) return;
      const dx = e.clientX - s.x, dy = e.clientY - s.y; s = null; el.classList.remove("held");
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 110) decide(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy < 0 ? "up" : "down");
      else { el.style.transform = ""; el.dataset.lean = ""; }
    };
    el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
  }

  dlg.addEventListener("click", e => {
    const t = e.target.closest("[data-move],[data-t]"); if (!t) return;
    if (t.dataset.move) decide(t.dataset.move);
    if (t.dataset.t === "close") dlg.close();
    if (t.dataset.t === "undo" && history.length) { if (history.pop()) library.undo(); i--; done--; paint(); }
  });
  dlg.addEventListener("keydown", e => {
    const k = { ArrowRight: "right", ArrowLeft: "left", ArrowUp: "up", ArrowDown: "down", " ": "down" }[e.key];
    if (k && !(e.key === " " && e.target.closest("button"))) { e.preventDefault(); decide(k); }
    if ((e.key === "z" || e.key === "Z") && (e.ctrlKey || e.metaKey) && history.length) { e.preventDefault(); if (history.pop()) library.undo(); i--; done--; paint(); }
  });

  return {
    open(ids) {
      queue = ids.map(id => library.get(id)).filter(Boolean); i = 0; done = 0; history = [];
      paint(); dlg.showModal(); dlg.focus({ preventScroll: true });
    },
  };
}
