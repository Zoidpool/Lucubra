// Covers: how a book looks.
import { createCodes } from "./codes.js?v=0c97cf25e5";
// Interface: createCovers(meta, wiki) -> { look({ colours, pictures }), colours, pictures, dims(book), cloth(book), paint(book), codes, front(book), spine(book), pagesOf(book), yearOf(book) }
//  - look({ colours, pictures }): how the page draws books now: the colour mode (any name; unknown = "shelf") and
//    whether to show cover pictures.
//    The page calls it once before each redraw; every module that draws a book then paints it the same way.
//    (Sorting and the colour key don't depend on it: they pass the mode to codes.js themselves.)
//  - colour comes from codes.js: cloth(b) is the binding colour in that mode; paint(b) is the inline style (colour, lettering, shelf cap).
//  - meta ({ id: { pages, year } }) is a fallback for books with no page count or year; the catalogue fills those in now, so it's usually {}.
//  - wiki is data/wiki.json ({ id: { cover, page } }): cover pictures from each book's Wikipedia article
//    (fetched by tools/wiki_covers.py), one source so they look alike.
//    The pictures sit on four JPEG sheets, data/covers-<n>.jpg (the artifact can't hold 700 files), each cover
//    cropped to 2:3 in one cell; wiki[id] says which sheet and where ({ pack, x, y, sw, sh }).
//  - pictures (settable) picks the face: false draws every cover as lettered cloth with a genre emblem;
//    true shows the Wikipedia picture (or a cover you added) where there is one, and the cloth everywhere else.

const CLOTH = {
  "Epic Fantasy": "#6A2C2A", "Science Fiction": "#24456A", "Detective & Mystery": "#3D3F5C", "Russian Classics": "#7C2E22",
  "World Literature": "#53632E", "European Classics": "#7A5424", "Modern Classics": "#2F5650", "Philosophy & Strategy": "#523A63",
  "Psychology": "#2F6466", "Epic Poetry & Antiquity": "#86641F", "Adventure & Historical Fiction": "#874322",
  "Gothic & Horror Classics": "#43202F", "Childhood Classics": "#46743E", "Romanian Literature": "#21457A",
  "Comics & Graphic Novels": "#953E2E", "Football & Sport": "#2D6340", "Business & Ideas": "#584A38", "Black Library": "#26352D", "Other": "#5E4C3A",
};
export const CATS = Object.keys(CLOTH);
export const clothOf = cat => CLOTH[cat] || CLOTH.Other;

const G = "#E9D49A";
const EMBLEM = {
  "Epic Fantasy": `<path d="M50 14v58M38 60h24M46 72h8v8h-8z" stroke="${G}" stroke-width="3" fill="none"/>`,
  "Science Fiction": `<circle cx="50" cy="48" r="16" fill="none" stroke="${G}" stroke-width="3"/><ellipse cx="50" cy="48" rx="30" ry="8" fill="none" stroke="${G}" stroke-width="2" transform="rotate(-18 50 48)"/>`,
  "Detective & Mystery": `<circle cx="44" cy="42" r="15" fill="none" stroke="${G}" stroke-width="3"/><path d="M55 53l17 17" stroke="${G}" stroke-width="5" stroke-linecap="round"/>`,
  "Russian Classics": `<path d="M50 16c10 12 20 18 20 30 0 8-8 12-20 12s-20-4-20-12c0-12 10-18 20-30zM36 58h28v20H36z" fill="none" stroke="${G}" stroke-width="3"/><path d="M50 8v8" stroke="${G}" stroke-width="2"/>`,
  "World Literature": `<circle cx="50" cy="46" r="24" fill="none" stroke="${G}" stroke-width="3"/><path d="M26 46h48M50 22c-12 14-12 34 0 48M50 22c12 14 12 34 0 48" fill="none" stroke="${G}" stroke-width="2"/>`,
  "European Classics": `<path d="M50 20c-8 10-8 22 0 30 8-8 8-20 0-30zM50 50c-12-4-22 0-24 10 10 2 20-2 24-10zM50 50c12-4 22 0 24 10-10 2-20-2-24-10zM50 50v24" fill="none" stroke="${G}" stroke-width="2.5"/>`,
  "Modern Classics": `<path d="M50 18l22 30-22 30-22-30z" fill="none" stroke="${G}" stroke-width="3"/><path d="M50 30l12 18-12 18-12-18z" fill="${G}" opacity=".5"/>`,
  "Philosophy & Strategy": `<path d="M22 46c14-18 42-18 56 0-14 18-42 18-56 0z" fill="none" stroke="${G}" stroke-width="3"/><circle cx="50" cy="46" r="8" fill="${G}"/>`,
  "Psychology": `<path d="M50 46m0 0c4 0 6 3 6 6s-4 8-10 8-12-6-12-12 6-16 16-16 18 8 18 18-8 22-22 22" fill="none" stroke="${G}" stroke-width="3"/>`,
  "Epic Poetry & Antiquity": `<path d="M30 24h40M33 30h34M36 30v40M50 30v40M64 30v40M30 70h40M27 76h46" stroke="${G}" stroke-width="3" fill="none"/>`,
  "Adventure & Historical Fiction": `<path d="M50 14l7 27 27 7-27 7-7 27-7-27-27-7 27-7z" fill="none" stroke="${G}" stroke-width="2.5"/><circle cx="50" cy="48" r="4" fill="${G}"/>`,
  "Gothic & Horror Classics": `<path d="M60 20a28 28 0 1 0 0 56 22 22 0 1 1 0-56z" fill="${G}" opacity=".85"/>`,
  "Childhood Classics": `<path d="M50 16l9 20 22 2-17 14 5 22-19-12-19 12 5-22-17-14 22-2z" fill="none" stroke="${G}" stroke-width="2.5"/>`,
  "Romanian Literature": `<circle cx="50" cy="48" r="12" fill="${G}"/><path d="M50 22v-8M50 82v-8M24 48h-8M84 48h-8M32 30l-6-6M74 72l-6-6M68 30l6-6M26 72l6-6" stroke="${G}" stroke-width="3"/>`,
  "Comics & Graphic Novels": `<path d="M22 26h56v34H46l-14 12v-12H22z" fill="none" stroke="${G}" stroke-width="3"/><path d="M32 38h36M32 48h24" stroke="${G}" stroke-width="2"/>`,
  "Football & Sport": `<circle cx="50" cy="48" r="24" fill="none" stroke="${G}" stroke-width="3"/><path d="M50 38l9 7-3 11H44l-3-11zM50 24v14M59 45l13-4M56 56l8 12M44 56l-8 12M41 45l-13-4" fill="none" stroke="${G}" stroke-width="2"/>`,
  "Business & Ideas": `<path d="M26 74h48M32 74V58M44 74V48M56 74V38M68 74V24" stroke="${G}" stroke-width="6"/>`,
  "Black Library": `<circle cx="50" cy="48" r="20" fill="none" stroke="${G}" stroke-width="7" stroke-dasharray="6 5"/><circle cx="50" cy="48" r="8" fill="${G}"/>`,
  "Other": `<path d="M30 30h40v36H30z" fill="none" stroke="${G}" stroke-width="3"/>`,
};

const hash = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function createCovers(meta = {}, wiki = {}) {
  const pagesOf = b => b.pages || meta[b.id]?.pages || null;
  const yearOf = b => b.year ?? meta[b.id]?.year ?? null;
  const codes = createCodes({ yearOf, pagesOf });
  const cloth = b => b.cloth || codes.colour(b, api.colours).css;
  const paint = b => b.cloth ? `--c:${b.cloth};--ct:#ecd393;--cap:${b.cloth}` : codes.paint(b, api.colours);
  // a Wikipedia picture is one 240x360 cell of a sheet, drawn as a background that fills whatever box it sits in
  const CW = 240, CH = 360;
  const sheetCell = b => {
    const v = api.pictures && !b.coverData && wiki[b.id];
    if (!v || v.pack == null) return null;
    return `background-image:url(data/covers-${v.pack}.jpg);background-size:${(v.sw / CW) * 100}% ${(v.sh / CH) * 100}%;`
      + `background-position:${(v.x / (v.sw - CW)) * 100}% ${(v.y / (v.sh - CH)) * 100}%`;
  };
  // book geometry in px: h height, t thickness (spine width), w cover width
  const dims = b => {
    const p = pagesOf(b) || 320, k = hash(b.id) % 9;
    const h = Math.round(Math.max(118, Math.min(176, 120 + p / 16 + k * 2)));
    return { h, t: Math.round(Math.max(18, Math.min(54, 12 + p / 26))), w: Math.round(h * 0.68) };
  };
  const drawn = b => {
    const t = String(b.title).split(":")[0];
    return `<svg viewBox="0 0 100 150" preserveAspectRatio="none" class="drawn" aria-hidden="true">
      <rect width="100" height="150" fill="${cloth(b)}"/>
      <rect x="6" y="6" width="88" height="138" fill="none" stroke="${G}" stroke-width="1.2" opacity=".8"/>
      <rect x="9" y="9" width="82" height="132" fill="none" stroke="${G}" stroke-width=".5" opacity=".6"/>
      <g transform="translate(0 46) scale(1 .9)" opacity=".95">${EMBLEM[b.category] || EMBLEM.Other}</g>
    </svg><div class="dt"><b>${esc(t)}</b><span>${esc(b.author || "")}</span></div>`;
  };
  const front = b => {
    if (api.pictures && b.coverData) return `<img src="${esc(b.coverData)}" alt="" loading="lazy" decoding="async">`;
    const cell = sheetCell(b);
    return cell ? `<i class="wpic" style="${cell}"></i>` : drawn(b);
  };
  const spine = b => `<span class="sp-t">${esc(String(b.title).split(":")[0])}</span><span class="sp-a">${esc((b.author || "").split(" ").pop())}</span>${codes.marks(b)}`;
  const api = { colours: "shelf", pictures: false, look({ colours, pictures }) { api.colours = codes.modeOf(colours); api.pictures = !!pictures; }, dims, cloth, paint, codes, front, spine, pagesOf, yearOf };
  return api;
}
