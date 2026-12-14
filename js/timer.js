// Timer: one reading session at a time, kept across reloads (saving reloads the page).
// Interface: createTimer(prefs) -> { start(id), stop() -> { id, minutes } | null, running() -> { id, start } | null, elapsed() -> seconds }
//   prefs: prefs.js; the running session is its "timer" (on the public site's sample, kept in this page only)
export function createTimer(prefs) {
  const read = () => prefs.get("timer") || null;
  const write = v => prefs.set("timer", v || null);
  let cur = read();
  return {
    start(id) { cur = { id, start: Date.now() }; write(cur); },
    stop() { if (!cur) return null; const r = { id: cur.id, minutes: (Date.now() - cur.start) / 60000 }; cur = null; write(null); return r; },
    running: () => cur,
    elapsed: () => (cur ? Math.floor((Date.now() - cur.start) / 1000) : 0),
  };
}
export const clock = s => `${Math.floor(s / 3600) ? Math.floor(s / 3600) + ":" : ""}${String(Math.floor(s / 60) % 60).padStart(Math.floor(s / 3600) ? 2 : 1, "0")}:${String(s % 60).padStart(2, "0")}`;
