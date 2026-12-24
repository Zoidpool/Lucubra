// Taste: why a book suits this reader.
// Interface: makeTaste(books) -> (book) => { score, why }   (pure; rebuild after the shelves change)

import { hasRead } from "./library.js?v=fbed199910";

export const LISTS = {
  "Modern Library 100": "Modern Library 100", "BBC Big Read": "BBC Big Read", "Le Monde 100": "Le Monde 100",
  "Hugo Award": "Hugo winner", "Nebula Award": "Nebula winner", "CWA Top 100 Crime": "CWA Top 100",
  "Pulitzer Prize Fiction": "Pulitzer winner", "50 Psychology Classics": "50 Psychology Classics",
  "FourFourTwo Top 50 Football Books": "FourFourTwo Top 50",
};

export function makeTaste(books) {
  const read = books.filter(hasRead);
  const reading = books.filter(b => b.status === "reading");
  const weight = b => b.reaction === "loved" ? 2 : b.reaction === "not-for-me" ? -1 : b.rating ? (b.rating - 2.5) / 1.2 : 1;
  const A = {}, An = {}, C = {}, Cn = {}, Ser = {}, SerMax = {}, top = {}, inR = {};
  for (const b of read) {
    A[b.author] = (A[b.author] || 0) + weight(b); An[b.author] = (An[b.author] || 0) + 1;
    C[b.category] = (C[b.category] || 0) + weight(b); Cn[b.category] = (Cn[b.category] || 0) + 1;
    if (b.series) { Ser[b.series] = (Ser[b.series] || 0) + 1; SerMax[b.series] = Math.max(SerMax[b.series] || 0, parseFloat(b.seriesIndex) || 0); }
    if (b.favorite || b.rating === 5) top[b.author] ??= b.title;
  }
  for (const b of reading) if (b.series) inR[b.series] = b;
  const maxC = Math.max(1, ...Object.values(C));

  return b => {
    let s = 0, why = null;
    const idx = parseFloat(b.seriesIndex);
    if (b.series && inR[b.series]) { s += idx === (parseFloat(inR[b.series].seriesIndex) || 0) + 1 ? 30 : 16; why = `You're reading “${inR[b.series].title}” now; this continues ${b.series}.`; }
    if (!why && b.series && Ser[b.series]) {
      const next = idx === SerMax[b.series] + 1;
      s += next ? 28 : 12;
      why = next ? `The next ${b.series} book. You've read ${Ser[b.series]} so far.` : `You've read ${Ser[b.series]} of the ${b.series} books.`;
    }
    if (!why && top[b.author] && top[b.author] !== b.title) { s += 22; why = `By ${b.author}, who wrote “${top[b.author]}”, one of your top-rated books.`; }
    if (!why && (A[b.author] || 0) > 0) { s += 13; why = `You've read ${An[b.author]} by ${b.author}.`; }
    s += 20 * Math.max(0, C[b.category] || 0) / maxC;
    if (!why && (C[b.category] || 0) > 0) why = `${b.category}: you've finished ${Cn[b.category]} from this shelf.`;
    const L = (b.lists || []).length;
    s += Math.min(L * 3, 12);
    if (!why && L) why = `On ${L} of the great-books lists, including ${LISTS[b.lists[0]] || b.lists[0]}.`;
    if (b.note) s += 6;
    return { score: s, why: b.note || why || "A classic worth a place on the shelf." };
  };
}

export function pickWeighted(scored) {
  const total = scored.reduce((t, x) => t + Math.max(x.score, 0.5), 0);
  let r = Math.random() * total;
  for (const x of scored) { r -= Math.max(x.score, 0.5); if (r <= 0) return x; }
  return scored[scored.length - 1];
}
