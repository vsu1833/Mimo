/** Closer than this on screen, two pins can't both be tapped. */
const NEAR = 34;

/** Where a location is, in pixels, on a map this far zoomed in (Web Mercator). */
function pixels({ lat, lng }: { lat: number; lng: number }, zoom: number) {
  const size = 512 * 2 ** zoom;
  const sin = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * size,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size,
  };
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Whether a card is on top of the middle of a pin, wherever on the page both are. */
export function isUnder(card: Box, pin: Box) {
  const x = (pin.left + pin.right) / 2;
  const y = (pin.top + pin.bottom) / 2;
  return x > card.left && x < card.right && y > card.top && y < card.bottom;
}

/**
 * Pins that would cover each other at this zoom, put together. Every place is
 * in exactly one group, in the given order; the selected one always stands
 * alone so it can be seen.
 */
export function groupPins<Place extends { id: string; lat: number; lng: number }>(
  places: readonly Place[],
  zoom: number,
  selectedId?: string | null,
): Place[][] {
  const groups: { x: number; y: number; places: Place[] }[] = [];
  const alone: Place[][] = [];
  for (const place of places) {
    if (place.id === selectedId) {
      alone.push([place]);
      continue;
    }
    const spot = pixels(place, zoom);
    const near = groups.find((g) => Math.hypot(g.x - spot.x, g.y - spot.y) < NEAR);
    if (near) near.places.push(place);
    else groups.push({ ...spot, places: [place] });
  }
  return [...groups.map((group) => group.places), ...alone];
}
