// Lucubra as an app on a phone or computer, and without internet (the public site only: the build adds the manifest,
// the icons and sw.js, tools/build_site.py). An installed copy is the same site in its own window.
// The Android app (native.js) counts as installed and has every page inside it already.
// Interface: inApp() -> is this page running as an installed app?
//            createInstall({ win, onChange }) -> { state(), ask(), offline(), keepOffline() }
//   state()  "installed"  this is the app            "done"    it was installed from this page just now
//            "ready"      the browser can install it: ask() opens its question
//            "ios"        iPhone or iPad: only Safari's Share menu can    "manual"  any other browser: its own menu, if at all
//   keepOffline()  saves the whole site on this device (sw.js), so it opens without internet; offline() says when that's done
//   onChange()     called when state() or offline() may have changed
// The browser offers the install before this script has loaded, so index.html keeps the offer as window.installOffer
// and sends "installoffer".
export function inApp(win = globalThis) {
  try { return !!win.LucubraApp || win.navigator?.standalone === true || !!win.matchMedia?.("(display-mode: standalone)").matches; } catch { return false; }
}

export function createInstall({ win = globalThis, onChange = () => {} } = {}) {
  const nav = win.navigator || {};
  // an iPad says it is a Mac, but Macs have no touch screen
  const ios = /iPhone|iPad|iPod/.test(nav.userAgent || "") || (/Mac/.test(nav.platform || "") && nav.maxTouchPoints > 1);
  let done = false, saved = false;
  win.addEventListener?.("installoffer", () => onChange());
  win.addEventListener?.("appinstalled", () => { done = true; win.installOffer = null; onChange(); });
  return {
    ios,
    state: () => (inApp(win) ? "installed" : done ? "done" : win.installOffer ? "ready" : ios ? "ios" : "manual"),
    async ask() {
      const offer = win.installOffer; if (!offer) return false;
      win.installOffer = null; // each offer can be used once; the browser makes a new one if it was declined
      let yes = false;
      try { yes = (await offer.prompt())?.outcome === "accepted"; } catch { /* the browser took the offer back */ }
      if (yes) done = true;
      onChange();
      return yes;
    },
    offline: () => saved,
    async keepOffline() {
      if (win.LucubraApp) { saved = true; return onChange(); }
      if (!nav.serviceWorker) return;
      try { await nav.serviceWorker.register("sw.js", { updateViaCache: "none" }); await nav.serviceWorker.ready; saved = true; onChange(); }
      catch (e) { console.warn("offline copy:", e); } // the site still works, with internet
    },
  };
}
