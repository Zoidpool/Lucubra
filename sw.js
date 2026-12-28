// Keeps the whole site on this device, so Lucubra opens without internet. tools/build_site.py fills in VERSION and FILES.
// Your library isn't touched here: it's in the browser's own storage (js/keep.js).
// - Pages come from the internet first, always asking if there's a newer one (not the browser's own short memory), so an
//   update shows at once; without an answer in 3 seconds, the saved page opens.
// - Everything else carries its version in its address, so the saved file is always the right one.
// - What didn't change since the version saved before (the book lists, the fonts) is copied from it, not downloaded again.
// - One version is saved as a whole or not at all, and an older one is removed only when no page is using it.
const VERSION = "e641803c3d", FILES = ["data/isbns.bin?v=a50641a32e", "data/sample.json?v=1ba872cbe7", "data/stacks.json?v=38e245c048", "fonts/AlegreyaSans-3ed0426124.woff2", "fonts/AlegreyaSans-4d22d5f2f2.woff2", "fonts/AlegreyaSans-59dba5f6a8.woff2", "fonts/AlegreyaSans-634389bac2.woff2", "fonts/AlegreyaSans-a10220ebf2.woff2", "fonts/AlegreyaSans-f8d8d1b530.woff2", "fonts/BigShouldersDisplay-4c517c74d5.woff2", "fonts/BigShouldersDisplay-8a3351e100.woff2", "fonts/BodoniModa-11c0a57875.woff2", "fonts/BodoniModa-9ecbcfbcd1.woff2", "fonts/BodoniModa-a19a09555c.woff2", "fonts/BodoniModa-d4acfb97b5.woff2", "fonts/Caveat-32f7617160.woff2", "fonts/Caveat-706a1c4178.woff2", "fonts/CourierPrime-094f403348.woff2", "fonts/CourierPrime-2f71a031d4.woff2", "fonts/CourierPrime-6664e8d070.woff2", "fonts/CourierPrime-cdc2c2338c.woff2", "fonts/CourierPrime-d66eb6bddd.woff2", "fonts/CourierPrime-eb968b1e3e.woff2", "fonts/EBGaramond-3c5ecd6962.woff2", "fonts/EBGaramond-981cfa5703.woff2", "fonts/EBGaramond-b004307aa5.woff2", "fonts/EBGaramond-ef73a8c549.woff2", "fonts/fonts.css?v=4ddbba54d5", "fonts/IMFellEnglish-aac1174996.woff2", "fonts/IMFellEnglish-bfd8fc0890.woff2", "fonts/IMFellEnglishSC-4465f2cd93.woff2", "fonts/InstrumentSans-40fe78bf96.woff2", "fonts/InstrumentSans-f587e72780.woff2", "fonts/Jost-1bb29fad83.woff2", "fonts/Jost-b58a5805e1.woff2", "fonts/LibreCaslonText-0e9863cc32.woff2", "fonts/LibreCaslonText-1339359a4d.woff2", "fonts/LibreCaslonText-68858b6960.woff2", "fonts/LibreCaslonText-7d33464c9f.woff2", "fonts/LibreCaslonText-c392d55882.woff2", "fonts/LibreCaslonText-d0da8dda80.woff2", "icons/apple-180.png", "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png", "index.html", "js/app.js?v=e641803c3d", "js/arrange.js?v=e641803c3d", "js/backup.js?v=e641803c3d", "js/catalogue.js?v=e641803c3d", "js/codes.js?v=e641803c3d", "js/covers.js?v=e641803c3d", "js/cursor.js?v=e641803c3d", "js/defer.js?v=e641803c3d", "js/exports.js?v=e641803c3d", "js/flip.js?v=e641803c3d", "js/gaps.js?v=e641803c3d", "js/identity.js?v=e641803c3d", "js/importer.js?v=e641803c3d", "js/install.js?v=e641803c3d", "js/keep.js?v=e641803c3d", "js/library.js?v=e641803c3d", "js/name.js?v=e641803c3d", "js/native.js?v=e641803c3d", "js/picture.js?v=e641803c3d", "js/prefs.js?v=e641803c3d", "js/profile.js?v=e641803c3d", "js/query.js?v=e641803c3d", "js/reader.js?v=e641803c3d", "js/records.js?v=e641803c3d", "js/roomlayout.js?v=e641803c3d", "js/rooms.js?v=e641803c3d", "js/roomviews.js?v=e641803c3d", "js/shelf.js?v=e641803c3d", "js/site.js?v=e641803c3d", "js/sound.js?v=e641803c3d", "js/source.js?v=e641803c3d", "js/stacks-worker.js?v=e641803c3d", "js/stacks.js?v=e641803c3d", "js/stars.js?v=e641803c3d", "js/starters.js?v=e641803c3d", "js/state.js?v=e641803c3d", "js/taste.js?v=e641803c3d", "js/timer.js?v=e641803c3d", "js/triage.js?v=e641803c3d", "js/views.js?v=e641803c3d", "js/wrapped.js?v=e641803c3d", "manifest.webmanifest", "wrapped.html"];
const CACHE = "lucubra-" + VERSION, WAIT = 3000;
const LASTING = /^(data|fonts)\//; // their addresses change exactly when they do
const root = new URL("./", self.location).href;

self.addEventListener("install", e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  try {
    await Promise.all(FILES.map(async f => {
      const kept = LASTING.test(f) && await caches.match(f, { ignoreVary: true });
      if (kept) return cache.put(f, kept);
      const r = await fetch(new Request(f, { cache: f.includes("?v=") ? "default" : "reload" }));
      if (!r.ok) throw new Error(f + " " + r.status);
      // the host may still be handing out the last version's page: then try again another time
      if (f.endsWith(".html") && !(await r.clone().text()).includes("?v=" + VERSION)) throw new Error(f + " is another version");
      await cache.put(f, r);
    }));
  } catch (err) { await caches.delete(CACHE); throw err; }
})()));

self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("lucubra-") && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

const saved = async what => (await caches.open(CACHE)).match(what, { ignoreVary: true });

async function page(request, file) {
  const net = fetch(request.url, { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error(String(r.status)); return r; });
  net.catch(() => {});
  const late = new Promise(ok => setTimeout(ok, WAIT));
  try { const r = await Promise.race([net, late]); if (r) return r; } catch { /* no internet: the saved page */ }
  return (await saved(file)) || net;
}

self.addEventListener("fetch", e => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== "GET" || !url.href.startsWith(root)) return; // looking up a book's details goes straight out
  const path = url.href.slice(root.length).split(/[?#]/)[0];
  if (request.mode === "navigate") {
    const file = { "": "index.html", "index.html": "index.html", "wrapped.html": "wrapped.html" }[path];
    if (file) e.respondWith(page(request, file));
    return;
  }
  e.respondWith(saved(request).then(hit => hit || fetch(request)));
});
