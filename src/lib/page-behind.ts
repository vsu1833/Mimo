/** The page of this app that a link opens in this tab, or null for any other link. */
export function pageBehind(link: HTMLAnchorElement | null): URL | null {
  if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) {
    return null;
  }
  const url = new URL(link.href, location.href);
  return url.origin !== location.origin || url.pathname.startsWith("/api/") ? null : url;
}

/** The link something happened on, or inside of. */
export const linkAt = (event: Event) =>
  event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
