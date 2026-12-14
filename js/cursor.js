// Cursor: a brass ring that trails the pointer and says what a click will do. Mouse only; off when motion is reduced.
// Interface: startCursor() — reads data-cue on (or above) the hovered element, else "Open" over books.
//   data-cue-small on that element shows the cue as a small tag under the pointer instead of the big disc (for small,
//   close-set buttons such as the room switch, where the disc would cover the neighbours).
export function startCursor() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !matchMedia("(pointer: fine)").matches) return;
  const ring = document.createElement("div");
  ring.className = "cursor"; ring.setAttribute("aria-hidden", "true");
  ring.innerHTML = "<span></span>";
  document.body.appendChild(ring);
  const label = ring.firstChild;
  let x = innerWidth / 2, y = innerHeight / 2, cx = x, cy = y, shown = false;
  addEventListener("pointermove", e => {
    if (e.pointerType !== "mouse") return;
    x = e.clientX; y = e.clientY;
    if (!shown) { shown = true; cx = x; cy = y; ring.classList.add("on"); }
    const t = e.target.closest?.("[data-cue],[data-book],button,a,input,select,textarea,label");
    const cue = t?.dataset.cue ?? (t?.matches("[data-book]") ? "Open" : "");
    const tag = !!cue && t.hasAttribute("data-cue-small");
    ring.classList.toggle("big", !!cue && !tag);
    ring.classList.toggle("tag", tag);
    ring.classList.toggle("small", !!t && !cue);
    if (label.textContent !== cue) label.textContent = cue;
  }, { passive: true });
  document.addEventListener("pointerleave", () => { ring.classList.remove("on"); shown = false; });
  addEventListener("pointerdown", () => ring.classList.add("press"));
  addEventListener("pointerup", () => ring.classList.remove("press"));
  (function loop() {
    cx += (x - cx) * 0.2; cy += (y - cy) * 0.2;
    ring.style.transform = `translate(${cx}px, ${cy}px)`;
    requestAnimationFrame(loop);
  })();
}
