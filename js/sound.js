// Sound: recorded paper and wood noises, played quietly at the moments the app asks for.
// Interface: sound.play("page" | "open" | "close" | "slide" | "stamp" | "thud"), sound.muted (get/set, remembered in this browser),
//            sound.available (true when at least one recording is set below; the app shows its sound button only then).
// Synthesised sounds were tried and dropped (13 Dec 2026): they sounded like game effects, not paper. The recordings in
// sounds/ were cut from clips the user supplied, for the local app; their licence is unconfirmed, so the public build
// leaves them out (and the sound button with them) until they're replaced with CC0 or self-recorded ones.
// page: one page flip (turning pages, switching rooms, the wishlist); open / close: a book's cover opening and shutting.
// slide, stamp and thud have no recording yet, so those moments stay silent.
const FILES = {
  page: "sounds/page.mp3",
  open: "sounds/open.mp3",
  close: "sounds/close.mp3",
};
import { SITE } from "./site.js?v=dddabd28f6";
const VOLUME = 0.35;
let muted = false, prefs = null;
const cache = {};

export const sound = {
  available: !SITE.public && Object.keys(FILES).length > 0, // the public site plays none (the recordings aren't published)
  // where "sounds off" is remembered (prefs.js "mute"); the page calls this once at the start
  keep(p) { prefs = p; muted = !!p.get("mute"); },
  get muted() { return muted; },
  set muted(v) { muted = v; prefs?.set("mute", !!v); },
  play(kind) {
    if (muted || !this.available || !FILES[kind]) return;
    try {
      const a = (cache[kind] ||= new Audio(FILES[kind])).cloneNode();
      a.volume = VOLUME; a.play().catch(() => {});
    } catch { /* audio refused: stay silent */ }
  },
};
