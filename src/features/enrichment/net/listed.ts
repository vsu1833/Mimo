/**
 * Whether a page is there for anyone to find, or only opens for whoever was
 * given its link. The second kind is somebody's own, however easily it opens.
 */

/** Where people keep their own files and share them by a link. These pages don't say so themselves. */
const SHARED_BY_LINK = [
  "docs.google.com",
  "drive.google.com",
  "photos.google.com",
  "photos.app.goo.gl",
  "dropbox.com",
  "dropboxusercontent.com",
  "onedrive.live.com",
  "1drv.ms",
  "sharepoint.com",
  "icloud.com",
  "box.com",
  "loom.com",
];

export function sharedByLink(url: string) {
  const { hostname } = new URL(url);
  return SHARED_BY_LINK.some((host) => hostname === host || hostname.endsWith(`.${host}`));
}

/**
 * Asked of all search engines, or of Google's. "bingbot: noindex" is something
 * between the site and Bing.
 */
const STAY_AWAY = /(?:^|,)\s*(?:googlebot\s*:\s*)?(?:noindex|none)\b/i;

/** What a page says in its robots tag or header: that it's not to be found by searching. */
export function asksNotToBeFound(...said: (string | string[] | undefined)[]) {
  return said.flat().some((one) => STAY_AWAY.test(one ?? ""));
}
