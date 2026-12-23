// Keeping your library in this browser. Two places, so neither one's weakness loses anything:
//   - the browser's database (IndexedDB): room for thousands of books with cover photos, but it saves in the background,
//     so a change made in the moment the page closes might not get there;
//   - the small store (localStorage): about 5 MB, but it saves at once. It holds a copy too: the whole library, or, when that
//     doesn't fit, everything but the cover photos (lite; the photos then come from the database).
// Every save carries a number (at) that only goes up. Opening takes the copy with the higher one.
// Interface: createKeep({ local, box }) -> { load(), save({ entries, records }), onElsewhere(fn) }
//   load()  -> Promise<{ entries, records, behind } | null>   null: no library in this browser. behind: a newer copy exists but
//              couldn't be opened just now; saving is refused, so the older one never replaces it.
//   save()  -> Promise; rejects when the library isn't safely kept. error.code: "elsewhere" (another tab has saved since this
//              one opened), "unreachable" (see behind), none (no room, say).
//   onElsewhere(fn)   fn() when another tab saves.
//   startKeep(local)  gives a browser with no library an empty one; never replaces one.
//   idbBox() -> { get(), put(text) } | null   the database, holding one text; local: localStorage. Tests pass fakes for both.
export const KEY = "library-v1", AT = KEY + "-at";

const parse = text => { try { const s = JSON.parse(text); return s && Array.isArray(s.entries) ? { ...s, records: s.records || [] } : null; } catch { return null; } };
const read = (local, key) => { try { return local?.getItem(key) ?? null; } catch { return null; } };
const write = (local, key, text) => { try { if (!local) return false; local.setItem(key, text); return true; } catch { return false; } };
const fault = (code, message) => Object.assign(new Error(message), { code });

export function createKeep({ local = null, box = null } = {}) {
  const mark = () => +read(local, AT) || 0;       // the number of the newest save, from any tab
  let known = mark(), behind = false, queue = Promise.resolve();

  async function load() {
    const near = parse(read(local, KEY));
    let far = null, answered = !box;
    if (box) try { far = parse(await box.get()); answered = true; } catch { /* the database didn't open */ }
    // a copy with no number was written by a page from before there were two places: it has the latest changes
    const nearAt = near ? near.at ?? Infinity : -1, farAt = far ? far.at ?? 0 : -1;
    const best = nearAt >= farAt ? near : far;
    known = Math.max(mark(), Number.isFinite(nearAt) ? nearAt : 0, farAt, 0);
    if (!best) { behind = !answered && known > 0; return behind ? { entries: [], records: [], behind } : null; }
    let entries = best.entries;
    if (best.lite) {
      const photos = new Map((far?.entries || []).filter(e => e.coverData).map(e => [e.id, e.coverData]));
      entries = entries.map(({ photo, ...e }) => (photo && photos.has(e.id) ? { ...e, coverData: photos.get(e.id) } : e));
    }
    behind = !answered && (!!best.lite || mark() > (best === near ? nearAt : farAt));
    return { entries, records: best.records, behind };
  }

  async function save({ entries, records }) {
    if (behind) throw fault("unreachable", "a newer copy of the library couldn't be opened");
    if (mark() > known) throw fault("elsewhere", "another tab has saved since");
    const at = known = Math.max(Date.now(), known + 1), text = JSON.stringify({ at, entries, records });
    const was = { text: read(local, KEY), at: read(local, AT) };
    // the small store first, with nothing awaited before it: this is what survives closing the page
    let near = write(local, KEY, text) ? "all" : "";
    if (!near && entries.some(e => e.coverData)) near = write(local, KEY, JSON.stringify({ at, lite: true, entries: entries.map(({ coverData, ...e }) => (coverData ? { ...e, photo: 1 } : e)), records })) ? "lite" : "";
    if (near) write(local, AT, String(at));
    if (box) try {
      await (queue = queue.catch(() => {}).then(() => box.put(text)));
      if (!near && mark() < at) {   // an older copy that couldn't be replaced must not be taken for the latest
        try { local?.removeItem(KEY); } catch {}
        write(local, AT, String(at));
      }
      return;
    } catch { /* then the small store has to do */ }
    if (near === "all") return;
    // without its photos, and with no database to hold them: the full copy from before is worth more
    const old = parse(was.text);
    if (near === "lite" && old && !old.lite && mark() === at && write(local, KEY, was.text)) {
      if (was.at) write(local, AT, was.at); else try { local.removeItem(AT); } catch {}
    }
    throw fault(undefined, "no room to keep the library");
  }

  const onElsewhere = fn => globalThis.addEventListener?.("storage", e => { if (e.key === AT && +e.newValue > known) fn(); });
  return { load, save, onElsewhere };
}

export function startKeep(local = globalThis.localStorage) {
  if (!parse(read(local, KEY)) && !read(local, AT)) local?.setItem(KEY, JSON.stringify({ at: 1, entries: [], records: [] }));
}

export function idbBox({ name = "lucubra", patience = 5000 } = {}) {
  let idb; try { idb = globalThis.indexedDB; } catch { /* refused */ }
  if (!idb) return null;
  // opened for each use and closed after it, so an idle tab never holds the database
  const use = (mode, work) => new Promise((yes, no) => {
    const late = setTimeout(() => no(new Error("the database didn't answer")), patience);
    const stop = e => { clearTimeout(late); no(e instanceof Error ? e : e?.target?.error || new Error("the database failed")); };
    const open = idb.open(name, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("keep");
    open.onerror = open.onblocked = stop;
    open.onsuccess = () => {
      const db = open.result;
      try {
        const t = db.transaction("keep", mode), ask = work(t.objectStore("keep"));
        t.oncomplete = () => { clearTimeout(late); db.close(); yes(ask.result); };
        t.onabort = t.onerror = () => { db.close(); stop(t.error); };
      } catch (e) { db.close(); stop(e); }
    };
  });
  return { get: () => use("readonly", s => s.get("library")).then(v => v ?? null), put: text => use("readwrite", s => s.put(text, "library")) };
}
