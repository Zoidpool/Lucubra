// The stacks in the background (stacks.js, stacksInWorker): opens data/stacks.json and searches it off the page's own thread,
// so looking a book up never freezes the page. Takes { id, url, what: "search" | "find" | "size", args }, answers { id, answer }
// or { id, error }. The list is opened once, on the first question.
import { pageStacks } from "./stacks.js?v=f9e98714a1";

let stacks = null;
onmessage = async e => {
  const { id, url, what, args } = e.data;
  try { stacks ||= pageStacks(url); postMessage({ id, answer: await stacks[what](...args) }); }
  catch (err) { postMessage({ id, error: String(err?.message || err) }); }
};
