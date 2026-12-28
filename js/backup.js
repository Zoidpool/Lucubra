// Reads back the file "Download my library" makes (source.js, snapshot), so a library can be restored.
// Interface: readBackup(text) -> null                                  not one of these files (try exports.js instead)
//                            -> { ok: false, why }                      it looks like one, but can't be used
//                            -> { ok: true, saved, name, books, records, left }
//   name: the name on the shelves it came from (profile.js), or "";
//   books: ready for library.act("restore", null, { books }), exactly as they were saved; records: their catalogue records,
//   for source.remember; saved: when it was downloaded (or null); left: entries left out for having no title or author.
// The file may have been edited, or come from someone else, so every field the pages draw is checked here. A value of the
// wrong kind is dropped and the rest of the book is kept.
import { join } from "./records.js?v=0f378cb74b";
import { STATUS, COPIES, FIN_RE } from "./library.js?v=0f378cb74b";
import { cleanName } from "./profile.js?v=0f378cb74b";

const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
const num = v => typeof v === "number" && Number.isFinite(v);
const str = v => typeof v === "string";
const day = v => str(v) && FIN_RE.test(v);
const bool = v => typeof v === "boolean";
const some = (list, ok) => (Array.isArray(list) ? list.filter(ok) : undefined);
const each = (v, ok) => (ok(v) ? v : undefined);
const texts = v => some(v, str);
const pairs = v => (isObj(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => str(x) || num(x))) : undefined);
const log = v => some(v, x => isObj(x) && day(x.date) && num(x.page));
const putDown = v => each(v, x => isObj(x) && day(x.date) && (x.page == null || num(x.page)));
const dropped = v => (isObj(v) ? tidy(v, { date: x => each(x, day), page: x => each(x, num) }) : undefined);
const status = v => each(v, x => str(x) && Object.hasOwn(STATUS, x));

// field -> the value to keep, or undefined to drop it. A field not listed here is kept as it is: no page draws it.
const KEEP = {
  year: v => each(v, num), pages: v => each(v, num), currentPage: v => each(v, num), priorityOrder: v => each(v, num),
  rating: v => each(v, x => num(x) && x >= 0 && x <= 5),
  seriesIndex: v => each(v, x => num(x) || (str(x) && /^[\w .,–-]{1,20}$/.test(x))),
  title: v => each(v, str), author: v => each(v, str), series: v => each(v, str), publisher: v => each(v, str), language: v => each(v, str),
  category: v => each(v, str), note: v => each(v, str), thoughts: v => each(v, str), reaction: v => each(v, str), ref: v => each(v, str), seriesRef: v => each(v, str),
  favorite: v => each(v, bool), priority: v => each(v, bool),
  finishedDate: v => each(v, day), startedDate: v => each(v, day),
  lists: texts, isbns: texts, genres: texts, ids: pairs, seriesIds: pairs, from: pairs,
  copies: v => some(v, x => str(x) && Object.hasOwn(COPIES, x)),
  progressLog: log, putDown, dropped,
  sessions: v => some(v, x => isObj(x) && day(x.date) && num(x.minutes) && num(x.from) && num(x.to)),
  quotes: v => some(v, x => isObj(x) && str(x.text) && (x.page == null || num(x.page) || /^[\w .,–-]{1,20}$/.test(x.page))),
  reads: v => some(v, isObj)?.map(r => tidy(r, { started: KEEP.startedDate, finished: KEEP.finishedDate, stopped: KEEP.finishedDate, rating: KEEP.rating, reaction: KEEP.reaction, thoughts: KEEP.thoughts, page: KEEP.currentPage, log })),
  beforeStart: v => (isObj(v) ? tidy(v, { status, startedDate: KEEP.startedDate, currentPage: KEEP.currentPage, progressLog: log, putDown, dropped, priority: KEEP.priority, priorityOrder: KEEP.priorityOrder }) : undefined),
  cloth: v => each(v, x => str(x) && /^#[0-9a-f]{3,8}$/i.test(x)),
  coverData: v => each(v, x => str(x) && /^data:image\/(jpeg|png|webp|gif);base64,[\w+/=]+$/.test(x)),
};
function tidy(o, rules) {
  const out = {};
  for (const [k, v] of Object.entries(o)) {
    const kept = v === null || !Object.hasOwn(rules, k) ? v : rules[k](v);
    if (kept !== undefined) out[k] = kept;
  }
  return out;
}

export function readBackup(text) {
  const t = String(text ?? "").replace(/^\uFEFF/, "").trimStart();
  if (!/^[{[]/.test(t)) return null;
  const no = why => ({ ok: false, why });
  let f;
  try { f = JSON.parse(t); } catch { return no("This file is damaged or was cut short, so it can't be read. If you have another copy, try that one."); }
  if (!isObj(f) || !Array.isArray(f.entries) || !Array.isArray(f.records)) return no("This isn't a library downloaded from Lucubra. Choose the my-library file, or a spreadsheet export from another site.");
  const entries = f.entries.filter(isObj).map(e => (isObj(e.mine) ? e : { ...e, mine: {} }));
  const records = f.records.filter(r => isObj(r) && str(r.key)).map(r => {
    const c = r.kind === "series" ? { ...r, name: str(r.name) ? r.name : "Untitled" } : tidy(r, KEEP);
    if (isObj(c.ids)) c.ids = pairs(c.ids); else delete c.ids;
    if (Array.isArray(c.partOf)) c.partOf = c.partOf.filter(p => isObj(p) && str(p.ref)); else delete c.partOf;
    return c;
  });
  const all = join(entries, records).map(b => {
    const c = tidy(b, KEEP);
    c.status = status(c.status) ?? "to-read";
    if (!str(c.category)) c.category = "Other";
    return c;
  });
  const books = all.filter(b => b.title?.trim() && b.author?.trim());
  if (!books.length) return no("There are no books in this copy.");
  const when = str(f.saved) && !Number.isNaN(Date.parse(f.saved)) ? f.saved : null;
  return { ok: true, saved: when, name: str(f.name) ? cleanName(f.name) : "", books, records, left: f.entries.length - books.length };
}
