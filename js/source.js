// Where your library comes from, and where its changes go: one decision, shared by every page.
// Interface: openLibrary({ fetch, storage, box, claude, base, sample, onReadOnly })   (base: null = there are no data files to look for)
//   storage and box are the two places this browser keeps the library (keep.js); storage: null = neither is looked at.
//   -> { origin, books, store, snapshot(books), remember(records, { over }), behind, onElsewhere(fn) }
//   behind: a newer copy of the library couldn't be opened just now, so nothing is saved; onElsewhere(fn): another tab has saved.
//   origin, the first that applies:
//     "artifact"  opened as a Claude artifact: data/library.json and data/catalogue.json are the truth, and saving publishes them
//                 (if the artifact can't be written, changes stay in this tab and onReadOnly() is called once);
//     "browser"   this browser has a saved copy (it wins over the files, so your changes survive a reload);
//     "files"     the data files next to the page (your own folder, or a host that serves them);
//     "sample"    nothing else, and a sample was given (the public site's starting library). The sample is never saved:
//                 store.save does nothing, so no page can write it into this browser (changes last until a reload);
//     "empty"     nothing at all.
//   books: library entries joined with their catalogue records (records.js), ready for createLibrary.
//   store.save(books): what createLibrary calls; it splits against the newest catalogue records, never the ones first loaded.
//   snapshot(books): your library as one file ({ kind: "library", saved, entries, records }), for Download (backup.js reads it back).
//   remember(records): catalogue records that came with a restored copy, so a fact you corrected keeps the record's own value
//     underneath; a record already known stays, unless over is true.
// startOwnLibrary(storage): before a visitor brings their own library, give this browser an empty one if it has none
//   (one that is there is never replaced). From then on openLibrary finds "browser" and saves there.
// Every dependency is passed in (fetch, storage, claude), so tests/source.test.mjs runs it with fakes.
import { join, split } from "./records.js?v=97832f4c56";
import { createKeep, startKeep, idbBox, KEY } from "./keep.js?v=97832f4c56";

export const BROWSER_KEY = KEY;
const lines = a => "[\n" + a.map(x => JSON.stringify(x)).join(",\n") + "\n]\n";
const getJSON = (fetch, url) => fetch(url).then(r => (r.ok ? r.json() : null)).catch(() => null);
const READ_ONLY = ["not_writer", "not_granted", "capability_disabled", "not_declared"];

export const startOwnLibrary = startKeep;

export async function openLibrary({ fetch = globalThis.fetch, storage = globalThis.localStorage, box = storage ? idbBox() : null, claude = globalThis.window?.claude, base = "data/", sample = null, onReadOnly = null } = {}) {
  const inArtifact = !!claude?.use, keep = createKeep({ local: storage, box }), saved = inArtifact || !(storage || box) ? null : await keep.load();
  let origin, entries = [], records = [];
  if (saved) [origin, entries, records] = ["browser", saved.entries, saved.records || []];
  else {
    const [e, r] = base == null ? [null, null] : await Promise.all([getJSON(fetch, base + "library.json"), getJSON(fetch, base + "catalogue.json")]);
    if (inArtifact || e) [origin, entries, records] = [inArtifact ? "artifact" : "files", e || [], r || []];
    else if (sample) { const s = typeof sample === "function" ? await sample() : sample; [origin, entries, records] = ["sample", s.entries || [], s.records || []]; }
    else origin = "empty";
  }

  // the catalogue records as last saved: every save and download splits against these
  let latest = records;
  const cut = books => { const f = split(books, latest); latest = f.records; return f; };
  const toBrowser = async books => { await keep.save(cut(books)); };
  let readOnly = false;
  const toArtifact = api => async books => {
    const f = cut(books);
    if (readOnly) return;
    try { await api.publish({ "data/library.json": lines(f.entries), "data/catalogue.json": lines(f.records) }); }
    catch (err) {
      if (READ_ONLY.includes(err?.code)) { readOnly = true; onReadOnly?.(); return; }
      if (err?.code !== "conflict") throw err;
    }
  };

  // in an artifact, saving waits until we know whether it can be written; a save asked for meanwhile goes as soon as we do
  let write = origin === "sample" ? async () => {} : inArtifact ? null : toBrowser, pending = null;
  if (inArtifact) {
    const ready = w => { write = w; if (pending) { const b = pending; pending = null; write(b); } };
    Promise.resolve(claude.use("artifact")).then(api => ready(api ? toArtifact(api) : toBrowser), () => ready(toBrowser));
  }
  const store = { async save(books) { if (!write) { pending = books; return; } return write(books); } };

  const snapshot = books => { const f = split(books, latest); return { kind: "library", saved: new Date().toISOString(), entries: f.entries, records: f.records }; };
  const remember = (more, { over = false } = {}) => {
    const m = new Map((over ? latest : more).map(r => [r.key, r]));
    for (const r of over ? more : latest) m.set(r.key, r);
    latest = [...m.values()];
  };
  return { origin, books: join(entries, records), store, snapshot, remember, behind: !!saved?.behind, onElsewhere: keep.onElsewhere };
}
