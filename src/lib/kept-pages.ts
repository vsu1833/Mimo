/**
 * Pages this browser keeps for a few minutes (see `viewer-cache.ts`) don't hear
 * of a change by themselves. After most changes the server shows the page
 * again, and that clears them all. Following someone or adding a post's film
 * to the library doesn't, as it would lose the reader's place in a list. Those
 * say so here instead: the next page of the person's own things is then read
 * again as they get to it (`KeepCurrent`).
 */
let outdated = false;

export function pagesOutdated() {
  outdated = true;
}

/** Whether anything changed since this was last asked. */
export function takeOutdated() {
  const was = outdated;
  outdated = false;
  return was;
}
