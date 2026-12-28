// Preferences: the small things this browser remembers besides the library itself (which source.js keeps).
// Interface: createPrefs({ local, session, keep }) -> { get(name), set(name, value), remove(name) }
//   name: one of NAMES below; any other name throws (a typo should fail loudly, not quietly forget).
//   get: the value as it was set, or undefined. set(name, null | undefined) is remove. Storage that is full, missing
//   or refused is silent: a preference is never worth an error.
//   local, session: the browser's localStorage and sessionStorage (or fakes); either may be null (nothing kept there).
//   keep: false for the public site's sample: the names that belong to a library (marked `own` below) are kept only in
//   this page, so looking around the sample never changes what the visitor's own library remembers.
// Where each one is used is noted beside it.
const NAMES = {
  views:  { area: "local",   key: "ath-views", own: true },          // your saved views (app.js)
  goal:   { area: "local",   key: "ath-goal", own: true },           // the yearly reading goal (rooms.js, the diary)
  timer:  { area: "local",   key: "ath-candle", own: true },         // the reading session running now (timer.js)
  copied: { area: "local",   key: "ath-copied", own: true },         // the day you last downloaded a copy of your library (app.js)
  since:  { area: "local",   key: "ath-since", own: true },          // the day of the first change since that copy (app.js, profile.js copyDue)
  later:  { area: "local",   key: "ath-later", own: true },          // the day "Not now" was pressed on the suggestion to download a copy
  name:   { area: "local",   key: "ath-name", own: true },           // your name, shown on your shelves and year cards (profile.js)
  mute:   { area: "local",   key: "ath-mute" },                      // paper sounds off (sound.js)
  google: { area: "local",   key: "google-books-key", raw: true },   // your own Google Books key, if you added one (app.js)
  ui:     { area: "session", key: "ath-ui2" },                       // view settings for this tab: size, open groups (app.js)
  open:   { area: "session", key: "ath-open" },                      // the book open in the reader, reopened after a reload (reader.js writes, app.js reads)
  import: { area: "session", key: "ath-import" },                    // open the import sheet after the page reloads (app.js)
};

export function createPrefs({ local = globalThis.localStorage, session = globalThis.sessionStorage, keep = true } = {}) {
  const page = new Map(); // what isn't kept in the browser
  const where = name => {
    const n = NAMES[name]; if (!n) throw new Error(`No preference called "${name}"`);
    return { n, store: !keep && n.own ? null : n.area === "local" ? local : session };
  };
  return {
    get(name) {
      const { n, store } = where(name);
      if (!store) return page.get(name);
      try { const v = store.getItem(n.key); return v == null ? undefined : n.raw ? v : JSON.parse(v); } catch { return undefined; }
    },
    set(name, value) {
      const { n, store } = where(name);
      if (value == null) return this.remove(name);
      if (!store) { page.set(name, value); return; }
      try { store.setItem(n.key, n.raw ? String(value) : JSON.stringify(value)); } catch { /* full or refused */ }
    },
    remove(name) {
      const { n, store } = where(name);
      if (!store) { page.delete(name); return; }
      try { store.removeItem(n.key); } catch {}
    },
  };
}
