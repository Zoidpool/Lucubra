// Stars: ratings from 0.25 to 5 in quarter steps, shown as five stars filled to the exact quarter.
// Interface:
//   fmt(r) -> "4.25"            ("" when unrated)
//   view(r, cls) -> html        read-only stars, partly filled
//   input(r, attrs) -> html     a slider: hover to preview, click to set (where you click inside a star picks the quarter),
//                               arrows step 0.25 (shift: 1), Enter sets, Backspace clears. It fires a bubbling "stars" event
//                               with detail = the new rating (null to clear); the caller decides what that does.
// wire() runs once on import and listens on the document, so any input() in the page works without setup.
export const STEP = 0.25;
export const fmt = r => (r ? String(+(+r).toFixed(2)) : "");
const snap = r => Math.min(5, Math.max(0, Math.round(r / STEP) * STEP));

export const view = (r, cls = "") => r ? `<span class="qs ${cls}" role="img" aria-label="${fmt(r)} of 5 stars" style="--r:${r}"><i></i></span>` : "";

export const input = (r, attrs = "", label = "Your rating") =>
  `<span class="qin" role="slider" tabindex="0" aria-label="${label}" aria-valuemin="0" aria-valuemax="5" aria-valuenow="${r || 0}" aria-valuetext="${r ? fmt(r) + " of 5" : "Not rated"}" data-val="${r || 0}" ${attrs}>`
  + `<span class="qs" style="--r:${r || 0}"><i></i></span><b class="qv">${r ? fmt(r) : "Rate"}</b></span>`;

const show = (el, r, preview) => {
  el.querySelector(".qs").style.setProperty("--r", r);
  el.querySelector(".qv").textContent = r ? fmt(r) : preview ? "Clear" : "Rate";
  el.classList.toggle("qprev", !!preview);
};
const at = (el, x) => { const q = el.querySelector(".qs").getBoundingClientRect(); return snap(Math.ceil(((x - q.left) / q.width) * 5 / STEP) * STEP); };
const pick = (el, r) => el.dispatchEvent(new CustomEvent("stars", { bubbles: true, detail: r || null }));

(function wire() {
  document.addEventListener("pointermove", e => {
    const el = e.target.closest?.(".qin"); if (!el || e.pointerType !== "mouse") return;
    show(el, Math.max(STEP, at(el, e.clientX)), true);
  });
  document.addEventListener("pointerout", e => {
    const el = e.target.closest?.(".qin"); if (!el || el.contains(e.relatedTarget)) return;
    show(el, +el.dataset.val, false);
  });
  document.addEventListener("click", e => {
    const el = e.target.closest?.(".qin"); if (!el) return;
    e.stopPropagation();
    const r = Math.max(STEP, at(el, e.clientX));
    pick(el, r === +el.dataset.val ? null : r);
  }, true);
  document.addEventListener("keydown", e => {
    const el = e.target.closest?.(".qin"); if (!el) return;
    const cur = +(el.dataset.pv ?? el.dataset.val), d = e.shiftKey ? 1 : STEP;
    let nv = null;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") nv = snap(cur + d);
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") nv = snap(cur - d);
    else if (e.key === "Home") nv = 0; else if (e.key === "End") nv = 5;
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); if (el.dataset.pv != null) { delete el.dataset.pv; pick(el, +cur || null); } return; }
    else if (e.key === "Backspace" || e.key === "Delete") { e.preventDefault(); e.stopPropagation(); delete el.dataset.pv; return pick(el, null); }
    else return;
    e.preventDefault(); e.stopPropagation();
    el.dataset.pv = nv; show(el, nv, true);
    el.setAttribute("aria-valuenow", nv); el.setAttribute("aria-valuetext", nv ? `${fmt(nv)} of 5, press Enter to set` : "Not rated");
  });
  document.addEventListener("focusout", e => {
    const el = e.target.closest?.(".qin"); if (!el || el.dataset.pv == null) return;
    const v = +el.dataset.pv; delete el.dataset.pv;
    if (v !== +el.dataset.val) pick(el, v || null);
  });
})();
