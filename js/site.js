// Which build this is. The local app (your own folder) is the default below; tools/build_site.py writes the public
// site's copy of this file with public: true.
// Interface: SITE.public  the public "try it" site: it opens on the sample library unless this browser holds the visitor's own,
//                         never saves changes to the sample, and shows no cover pictures and no sounds
//            SITE.sample  where the sample library file is ({ entries, records }), relative to the page
//            SITE.owner   whose library the sample is, for the banner
//            SITE.feedback  where visitors of the public site write what's broken or missing: a form on GitHub
//                         (public/.github/ISSUE_TEMPLATE/feedback.yml). Nothing about the visitor is put in the address
//            siteLibrary() -> { askSample, options }   what a page passes to openLibrary (source.js): on the public site,
//                         ?sample opens the sample without touching the visitor's own library (askSample), and there
//                         are no data files to look for; locally, the defaults. The installed app (install.js) never opens on
//                         the sample by itself: it is the reader's own, so it starts with empty shelves
import { inApp } from "./install.js?v=59c37d5daa";

export const SITE = { public: true, sample: "data/sample.json?v=59c37d5daa", owner: "Zoidpool", feedback: "https://github.com/Zoidpool/Lucubra/issues/new?template=feedback.yml" };
export function siteLibrary(search = globalThis.location?.search || "") {
  const askSample = SITE.public && new URLSearchParams(search).has("sample");
  return { askSample, options: SITE.public
    ? { storage: askSample ? null : globalThis.localStorage, base: null, sample: !askSample && inApp() ? null : () => fetch(SITE.sample).then(r => r.json()) }
    : {} };
}
