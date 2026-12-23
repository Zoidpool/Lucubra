// Turns an element of the page into a PNG, in the browser: nothing is uploaded, and there is no library to load.
// Interface: pictureOf(el, { css, width, height }) -> Promise<Blob>   el, already in the page and laid out at width x height px,
//              drawn with css (the page's own style text). Rejects if this browser can't do it.
//            zipOf([{ name, bytes }]) -> Uint8Array                   the files in one .zip (stored as they are: PNGs are already packed)
//            save(blob, name)                                         hands a file to the browser's downloads
//            fontFaces(css, families, text) -> [{ rule, url }]        the @font-face rules needed for this text (tested)
// How: the element is copied into an SVG (<foreignObject>), which the browser draws like any picture. A picture can't load
// anything from outside itself, so the fonts it uses are written into it first.

// ---------- fonts ----------
const inRange = (range, points) => range.split(",").some(part => {
  const [a, b] = part.trim().replace(/^u\+/i, "").split("-");
  const from = parseInt(a.replace(/\?/g, "0"), 16), to = parseInt(b ?? a.replace(/\?/g, "F"), 16);
  return points.some(p => p >= from && p <= to);
});
const clean = f => f.trim().replace(/^["']|["']$/g, "").toLowerCase();

export function fontFaces(css, families, text) {
  const want = new Set(families.map(clean)), points = [...new Set([...text].map(c => c.codePointAt(0)))];
  return [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].flatMap(([rule, body]) => {
    const family = /font-family:\s*([^;]+)/.exec(body)?.[1], url = /url\(\s*["']?([^"')]+)["']?\s*\)/.exec(body)?.[1], range = /unicode-range:\s*([^;]+)/.exec(body)?.[1];
    return family && url && want.has(clean(family)) && (!range || inRange(range, points)) ? [{ rule, url }] : [];
  });
}

const loaded = new Map(); // address -> promise, so a second picture doesn't fetch the same font again
const once = (key, make) => { if (!loaded.has(key)) loaded.set(key, make().catch(e => { loaded.delete(key); throw e; })); return loaded.get(key); };
const ask = async url => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} for ${url}`); return r; };
const asData = blob => new Promise((yes, no) => { const r = new FileReader(); r.onload = () => yes(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });

async function fontCss(el) {
  const families = new Set();
  for (const e of [el, ...el.querySelectorAll("*")]) families.add(getComputedStyle(e).fontFamily.split(",")[0]);
  const sheets = [...document.querySelectorAll('link[rel="stylesheet"]')].map(l => l.href);
  const out = [];
  for (const sheet of sheets) {
    const css = await once(sheet, async () => (await ask(sheet)).text());
    for (const { rule, url } of fontFaces(css, [...families], el.textContent + "0")) {
      const data = await once(new URL(url, sheet).href, async () => asData(await (await ask(new URL(url, sheet))).blob()));
      out.push(rule.replace(/url\([^)]*\)/, () => `url(${data})`));
    }
  }
  return out.join("\n");
}

// ---------- the picture ----------
export async function pictureOf(el, { css, width, height }) {
  void el.offsetWidth; await document.fonts.ready;
  const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), room = document.createElementNS(NS, "foreignObject");
  for (const [k, v] of Object.entries({ width, height, viewBox: `0 0 ${width} ${height}` })) svg.setAttribute(k, v);
  room.setAttribute("width", "100%"); room.setAttribute("height", "100%");
  const style = document.createElement("style"), box = document.createElement("div"), from = getComputedStyle(el.parentElement);
  style.textContent = await fontCss(el) + "\n" + css;
  box.style.cssText = `width:${width}px;height:${height}px;font-family:${from.fontFamily};font-size:${from.fontSize};line-height:${from.lineHeight};color:${from.color}`;
  const copy = el.cloneNode(true); copy.style.position = "relative"; copy.style.left = copy.style.top = "0";
  box.append(style, copy); room.append(box); svg.append(room);

  const img = new Image(width, height);
  // a data: address, not a blob: one, which would stop the canvas from being read back
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  await img.decode();
  const canvas = Object.assign(document.createElement("canvas"), { width, height }), pen = canvas.getContext("2d");
  // Safari can draw the first time before the picture's own fonts are ready; a moment later they are
  if (/^((?!chrome|android).)*safari/i.test(navigator.userAgent)) { pen.drawImage(img, 0, 0); await new Promise(r => setTimeout(r, 200)); pen.clearRect(0, 0, width, height); }
  pen.drawImage(img, 0, 0, width, height);
  return new Promise((yes, no) => canvas.toBlob(b => (b ? yes(b) : no(new Error("no picture came out"))), "image/png"));
}

// ---------- files ----------
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = bytes => { let c = 0xFFFFFFFF; for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };

export function zipOf(files, when = new Date()) {
  const time = when.getHours() << 11 | when.getMinutes() << 5 | when.getSeconds() >> 1, date = Math.max(0, when.getFullYear() - 1980) << 9 | (when.getMonth() + 1) << 5 | when.getDate();
  const parts = [], index = []; let at = 0;
  const block = (...fields) => { const v = new DataView(new ArrayBuffer(fields.reduce((n, [size]) => n + size, 0))); let o = 0; for (const [size, x] of fields) { size === 4 ? v.setUint32(o, x, true) : v.setUint16(o, x, true); o += size; } return new Uint8Array(v.buffer); };
  for (const f of files) {
    const name = new TextEncoder().encode(f.name), size = f.bytes.length;
    const same = [[2, 20], [2, 0x0800], [2, 0], [2, time], [2, date], [4, crc(f.bytes)], [4, size], [4, size], [2, name.length], [2, 0]]; // 0x0800: names are UTF-8
    parts.push(block([4, 0x04034B50], ...same), name, f.bytes);
    index.push(block([4, 0x02014B50], [2, 20], ...same, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]), name);
    at += 30 + name.length + size;
  }
  const len = index.reduce((n, p) => n + p.length, 0);
  const all = [...parts, ...index, block([4, 0x06054B50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, len], [4, at], [2, 0])];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0)); let o = 0;
  for (const p of all) { out.set(p, o); o += p.length; }
  return out;
}

export function save(blob, name) {
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
