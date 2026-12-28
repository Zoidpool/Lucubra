// Your profile: the name on your shelves, and looking after the only copy of your library. One profile per browser;
// there is no account and no password, and nothing here leaves the device.
// Interface: cleanName(text) -> a name fit to show (one line, at most 24 letters), or ""
//            whose(name, other = "Your") -> "Maya's", or `other` when there is no name
//            copyDue({ copied, since, snoozed, today }) -> is it time to suggest downloading a copy?
//              copied: the day of the last copy; since: the day of the first change made after it; snoozed: the day "Not now" was pressed
//              (days as library.js's today() writes them; any of them may be missing)
//            createProfile({ library, prefs, install, onName, onDownload, onRestore }) -> { render(el) }   the profile sheet
//              install: install.js's, or null where there is nothing to install (the local app)
import { HERE } from "./native.js?v=e641803c3d";
import { hasRead, today, dayDiff, fmtFinished } from "./library.js?v=e641803c3d";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const NAME_MAX = 24;
export const cleanName = s => [...String(s ?? "").replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim()].slice(0, NAME_MAX).join("").trim();
export const whose = (name, other = "Your") => (name ? `${name}'s` : other);

const FIRST = 7, AGAIN = 30, SNOOZE = 14; // days
export function copyDue({ copied, since, snoozed, today: now }) {
  if (!since) return false; // nothing has changed since the last copy
  if (snoozed && dayDiff(snoozed, now) < SNOOZE) return false;
  return copied ? dayDiff(copied, now) >= AGAIN : dayDiff(since, now) >= FIRST;
}

export function createProfile({ library, prefs, install = null, onName, onDownload, onRestore }) {
  const n0 = n => n.toLocaleString("en-GB"), books = n => `${n0(n)} book${n === 1 ? "" : "s"}`;

  function copyText() {
    const day = prefs.get("copied"), n = day ? dayDiff(day, today()) : null;
    return day ? `Your last copy is from ${n <= 0 ? "today" : n === 1 ? "yesterday" : fmtFinished(day)}.` : "You haven't downloaded a copy yet.";
  }

  // how to get the app here, by what this browser can do (install.js, state)
  function installing() {
    const s = install.state(), full = library.all().length > 0;
    const own = full ? ` It starts with its own empty shelves, so download a copy here first and restore it there.` : "";
    const how = {
      installed: `<p>You're in the app. It opens without internet; only looking up a book's details needs a connection.</p>`,
      done: `<p>Lucubra is installed. Open it from your home screen or your apps, and these same shelves will be there.</p>`,
      ready: `<p>Lucubra gets its own icon and window, with these same shelves, and opens without internet.</p><div class="row"><button type="button" class="btn ink" data-pf-install>Install Lucubra</button></div>`,
      ios: `<p>In Safari, press <b>Share</b>, then <b>Add to Home Screen</b>.${own}</p>`,
      manual: `<p>On Android, open your browser's menu and choose <b>Install</b> or <b>Add to Home screen</b>. On a computer, use Chrome or Edge and look for the install icon in the address bar.</p>`,
    }[s];
    return `<section class="pf-box"><h3>${s === "installed" || s === "done" ? "The app" : "Install it as an app"}</h3>${how}<p class="hint" data-pf-offline>${offline()}</p></section>`;
  }
  const offline = () => (install.offline() ? "Saved on this device: Lucubra opens here without internet." : "");

  function render(el) {
    const all = library.all(), read = all.filter(hasRead).length, name = prefs.get("name") || "";
    el.innerHTML = `<div class="pf"><h2>Your profile</h2>
      <section class="pf-box pf-who"><label class="lbl" for="pf-name">Your name</label>
        <input id="pf-name" maxlength="${NAME_MAX}" autocomplete="given-name" enterkeyhint="done" value="${esc(name)}" placeholder="What should your shelves say?">
        <p class="hint">Shown on your bookcase and your year cards, so it's in any card you share. You can leave it empty.</p>
        <p class="pf-sum">${all.length ? `${books(all.length)} here, ${n0(read)} read.` : "No books here yet."}</p></section>
      <section class="pf-box"><h3>Keep a copy</h3>
        <p>Your books are only in ${HERE}, on this device. Clearing its data, or losing the device, loses them. A downloaded copy brings everything back, here or on another device.</p>
        <p class="hint" data-pf-copy>${copyText()}</p>
        <div class="row wrap"><button type="button" class="btn ink" data-pf-down${all.length ? "" : " disabled"}>Download a copy</button><button type="button" class="btn ghost" data-pf-restore>Restore a copy</button></div></section>
      ${install ? installing() : ""}</div>`;
    const box = el.querySelector("#pf-name");
    box.oninput = () => onName(cleanName(box.value));
    box.onchange = () => { box.value = prefs.get("name") || ""; };
    box.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); box.blur(); } };
    el.querySelector("[data-pf-down]").onclick = async () => { await onDownload(); const t = el.querySelector("[data-pf-copy]"); if (t) t.textContent = copyText(); };
    el.querySelector("[data-pf-restore]").onclick = () => onRestore();
    const go = el.querySelector("[data-pf-install]");
    if (go) go.onclick = () => install.ask();
  }
  return { render };
}
