// Lucubra inside its Android app (android/, built by tools/build_apk.py). The app shows these same pages from inside itself; it helps
// with what a page can't do there: saving a file where you choose, and handing a picture to another app. In a browser, the browser does both.
// Interface: native            true inside the app
//            HERE              where the library is kept, for sentences: "this app" or "this browser"
//            saveFile(blob, name)   -> Promise<boolean>   true once it's saved (a browser: handed to its downloads); false if you backed out
//            canShare(file), shareFile(file) -> Promise   a picture to Instagram, WhatsApp...; rejects like navigator.share
//            back(doc)         Android's Back button: closes what is open on top -> true, or false when there is nothing to close
// The app puts window.LucubraApp there before the page loads ({ save, share }(job, name, type, base64)) and answers a job with
// window.lucubraDone(job, "ok" | "cancelled" | "failed"); Back calls window.lucubraBack().
const app = globalThis.LucubraApp || null;
export const native = !!app;
export const HERE = native ? "this app" : "this browser";

const waiting = new Map(); let last = 0;
if (native) {
  globalThis.lucubraDone = (job, how) => { const w = waiting.get(job); waiting.delete(job); if (w) how === "failed" ? w.no(new Error("The app couldn't do that")) : w.ok(how === "ok"); };
  globalThis.lucubraBack = () => back();
}
async function hand(what, blob, name) {
  const bytes = new Uint8Array(await blob.arrayBuffer()); let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return new Promise((ok, no) => { const job = ++last; waiting.set(job, { ok, no }); app[what](job, name, blob.type || "application/octet-stream", btoa(text)); });
}

export async function saveFile(blob, name) {
  if (native) return hand("save", blob, name);
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return true;
}
export const canShare = file => native || !!navigator.canShare?.({ files: [file] });
export const shareFile = file => (native ? hand("share", file, file.name) : navigator.share({ files: [file] }));

export function back(doc = document) {
  const d = [...doc.querySelectorAll("dialog[open]")].at(-1);
  if (d) { if (d.dispatchEvent(new Event("cancel", { cancelable: true }))) d.close(); return true; }
  const open = doc.querySelector("#pop:not([hidden])") || doc.querySelector("#fpanel:not([hidden])") || doc.querySelector("#yside.ysheet");
  if (!open) return false;
  open.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  return true;
}
