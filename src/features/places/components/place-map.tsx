"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import { MapPinOff } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { preconnect } from "react-dom";
import { cn } from "@/lib/utils";
import type { PlaceGroup } from "../location";
import { groupPins, isUnder } from "../pin-groups";

/**
 * The map: MapLibre GL (open source) drawing OpenFreeMap tiles (free, no
 * account or key; attribution shown in the corner as their terms ask). It
 * draws whatever it's given: the signed-in person's own places on their
 * private map, or publicly shared locations on a public one. The tile server
 * only ever sees which map area is being viewed, never a place.
 * If the map can't load (offline, no WebGL), `fallback` is shown instead.
 */

/**
 * The card about what was chosen, in the map's lower left corner: clear of its
 * buttons and of the credits. On a phone that corner is often below the screen,
 * so the card brings itself into view, clear of the bar at the bottom.
 */
export function OnMapCard({ label, children }: { label: string; children: ReactNode }) {
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    card.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [label]);
  return (
    <div
      ref={card}
      role="group"
      aria-label={label}
      data-map-card=""
      className="absolute inset-x-3 bottom-9 z-10 scroll-mt-20 scroll-mb-4 rounded-card border border-line bg-surface-raised p-3 shadow-3 max-md:scroll-mb-[calc(var(--spacing-bottomnav)+1rem)] sm:inset-x-auto sm:bottom-3 sm:left-3 sm:w-[23rem] sm:max-w-[calc(100%-1.5rem)]"
    >
      {children}
    </div>
  );
}

export interface MapPlace {
  id: string;
  title: string;
  lat: number;
  lng: number;
  group: PlaceGroup;
  visited: boolean;
  /** Its place in a public map's order, shown on the pin. */
  number?: number;
}

const TILES = "https://tiles.openfreemap.org";
const STYLES = {
  light: `${TILES}/styles/positron`,
  dark: `${TILES}/styles/dark`,
};

/** Whether the app is in dark mode (follows the theme class on <html>). */
function subscribeTheme(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}
const isDark = () => document.documentElement.classList.contains("dark");

let workerConfigured = false;

async function loadMapLibre() {
  const maplibre = await import("maplibre-gl");
  if (!workerConfigured) {
    // The worker file is emitted next to the app's other static files.
    maplibre.setWorkerUrl(
      new URL("../../../../node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url)
        .href,
    );
    workerConfigured = true;
  }
  return maplibre;
}

/** Whether something else, like the card about a place, is on top of its pin. */
function isCovered(pin: HTMLElement) {
  const box = pin.getBoundingClientRect();
  const front = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  if (front) return !pin.contains(front);
  // Nothing is found below the screen, where the map may still be on its way up from.
  const card = pin.closest(".keepsake-map")?.parentElement?.querySelector("[data-map-card]");
  return Boolean(card && isUnder(card.getBoundingClientRect(), box));
}

/** A numbered pin, or one standing for several places too close together. */
function stopElement(places: MapPlace[], onSelect: () => void) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "keepsake-stop";
  const [first] = places;
  const label =
    places.length > 1
      ? `${places.length} places close together: ${places.map((p) => p.title).join(", ")}`
      : `${first.number}. ${first.title}`;
  button.setAttribute("aria-label", label);
  button.title = places.length > 1 ? `${places.length} places` : first.title;
  if (places.length > 1) button.dataset.many = "true";
  // MapLibre positions the button itself, so its look belongs to the inside.
  const face = document.createElement("span");
  face.textContent = places.length > 1 ? `${places.length} places` : String(first.number);
  button.append(face);
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    onSelect();
  });
  return button;
}

function pinElement(place: MapPlace, onSelect: (id: string) => void) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "keepsake-pin";
  button.dataset.visited = String(place.visited);
  button.dataset.group = place.group;
  button.setAttribute("aria-label", place.title);
  button.title = place.title;
  // MapLibre positions the button itself, so its look belongs to the inside.
  button.append(document.createElement("span"));
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    onSelect(place.id);
  });
  return button;
}

export function PlaceMap({
  places,
  selectedId,
  onSelect,
  onSelectMany,
  onPick,
  fallback,
  interactive = true,
  keepView = false,
  embedded = false,
  refit = 0,
  label = "Map of your places",
  className,
}: {
  places: MapPlace[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  /**
   * Turns on grouping: pins too close to tell apart become one, which zooms in
   * when chosen. This is called when they share a spot, so zooming can't help.
   */
  onSelectMany?: (ids: string[]) => void;
  /** Called with the spot the person taps (for placing a pin). */
  onPick?: (location: { lat: number; lng: number }) => void;
  fallback?: React.ReactNode;
  interactive?: boolean;
  /** After the first fit, don't move the view when pins change (while picking a spot). */
  keepView?: boolean;
  /** Part of a page that scrolls: moving the map takes two fingers, or Ctrl. */
  embedded?: boolean;
  /** Change it to bring every place back into view, or a pin that was found by its name. */
  refit?: number;
  label?: string;
  className?: string;
}) {
  // The connection is ready by the time the map's own code has arrived.
  preconnect(TILES, { crossOrigin: "anonymous" });
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const library = useRef<Awaited<ReturnType<typeof loadMapLibre>> | null>(null);
  const markers = useRef(new Map<string, { ids: string[]; marker: Marker }>());
  const fitted = useRef(false);
  const fittedFor = useRef(refit);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState<number | null>(null);
  const dark = useSyncExternalStore(subscribeTheme, isDark, () => false);
  /** Whether the style the map has now is the dark one. */
  const styledDark = useRef(false);
  const select = useRef(onSelect);
  const pick = useRef(onPick);
  const selectMany = useRef(onSelectMany);
  useEffect(() => {
    select.current = onSelect;
    pick.current = onPick;
    selectMany.current = onSelectMany;
  });

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    let instance: MapLibreMap | null = null;
    let styled = false;
    loadMapLibre()
      .then((maplibre) => {
        if (cancelled || !container.current) return;
        library.current = maplibre;
        styledDark.current = isDark();
        instance = new maplibre.Map({
          container: container.current,
          style: styledDark.current ? STYLES.dark : STYLES.light,
          center: [0, 20],
          zoom: 1,
          attributionControl: { compact: true },
          interactive,
          cooperativeGestures: embedded,
          dragRotate: false,
          pitchWithRotate: false,
        });
        instance.touchZoomRotate.disableRotation();
        if (interactive) {
          instance.addControl(new maplibre.NavigationControl({ showCompass: false }), "top-right");
        }
        instance.on("click", (event) => {
          pick.current?.({ lat: event.lngLat.lat, lng: event.lngLat.lng });
        });
        instance.on("style.load", () => {
          styled = true;
        });
        instance.on("zoomend", () => {
          if (!cancelled) setZoom(instance!.getZoom());
        });
        instance.on("error", (event) => {
          // The map itself can't be had. One missing tile only leaves a gap.
          if (!cancelled && !styled) {
            console.warn("Map unavailable", event.error?.message);
            setFailed(true);
          }
        });
        map.current = instance;
        // Pins and the view don't need the background, which can be slow.
        setZoom(instance.getZoom());
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    const pins = markers.current;
    return () => {
      cancelled = true;
      pins.clear();
      instance?.remove();
      map.current = null;
    };
  }, [interactive, embedded]);

  // Follow the app theme.
  useEffect(() => {
    if (!ready || styledDark.current === dark) return;
    styledDark.current = dark;
    map.current?.setStyle(dark ? STYLES.dark : STYLES.light);
  }, [dark, ready]);

  // Pins. Ones that haven't changed are left alone, so they keep focus.
  const grouping = Boolean(onSelectMany) && zoom !== null;
  const groups = grouping ? groupPins(places, zoom, selectedId) : places.map((place) => [place]);
  const pinKey = (group: MapPlace[]) =>
    group
      .map((p) => [p.id, p.lat, p.lng, p.visited, p.group, p.number, p.title].join(":"))
      .join("|");
  const pinSignature = groups.map(pinKey).join("||");
  useEffect(() => {
    const instance = map.current;
    const maplibre = library.current;
    if (!ready || !instance || !maplibre) return;
    const pins = markers.current;
    const wanted = new Map(groups.map((group) => [pinKey(group), group]));
    for (const [key, { marker }] of pins) {
      if (wanted.has(key)) continue;
      marker.remove();
      pins.delete(key);
    }
    for (const [key, group] of wanted) {
      if (pins.has(key)) continue;
      const [place] = group;
      const bounds = new maplibre.LngLatBounds();
      for (const { lng, lat } of group) bounds.extend([lng, lat]);
      const choose = () => {
        if (group.length === 1) {
          select.current?.(place.id);
          return;
        }
        // Zoom in until they come apart, unless they never will.
        const camera = instance.cameraForBounds(bounds, { padding: 80, maxZoom: 18 });
        const apart = camera?.zoom && groupPins(group, camera.zoom).length > 1;
        if (apart) instance.easeTo({ ...camera, duration: 500 });
        else selectMany.current?.(group.map((p) => p.id));
      };
      const marker = new maplibre.Marker({
        element:
          place.number === undefined
            ? pinElement(place, (id) => select.current?.(id))
            : stopElement(group, choose),
        anchor: group.length > 1 ? "center" : "bottom",
      })
        .setLngLat(group.length > 1 ? bounds.getCenter() : [place.lng, place.lat])
        .addTo(instance);
      pins.set(key, { ids: group.map((p) => p.id), marker });
    }
    // `pinSignature` captures every change to `groups` that matters here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, pinSignature]);

  // Bring the places into view when they change.
  const spots = places.map((p) => `${p.id}:${p.lat}:${p.lng}`).join("|");
  useEffect(() => {
    const instance = map.current;
    const maplibre = library.current;
    if (!ready || !instance || !maplibre || !places.length) return;
    const asked = fittedFor.current !== refit;
    if (keepView && fitted.current && !asked) return;
    fitted.current = true;
    fittedFor.current = refit;
    if (places.length === 1) {
      if (keepView && asked) {
        const zoom = Math.max(instance.getZoom(), 15.5);
        instance.easeTo({ center: [places[0].lng, places[0].lat], zoom, duration: 600 });
        return;
      }
      instance.jumpTo({ center: [places[0].lng, places[0].lat], zoom: 14 });
      return;
    }
    const bounds = new maplibre.LngLatBounds();
    for (const place of places) bounds.extend([place.lng, place.lat]);
    instance.fitBounds(bounds, { padding: 60, maxZoom: 14, duration: 0 });
    // `spots` captures every change to `places` that matters here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, spots, refit]);

  // Selected pin.
  useEffect(() => {
    let chosen: Marker | null = null;
    for (const { ids, marker } of markers.current.values()) {
      const element = marker.getElement();
      const selected = ids.length === 1 && ids[0] === selectedId;
      element.dataset.selected = String(selected);
      element.setAttribute("aria-pressed", String(selected));
      element.style.zIndex = selected ? "2" : "";
      if (selected) chosen = marker;
    }
    const instance = map.current;
    if (chosen && instance && interactive) {
      const point = chosen.getLngLat();
      if (!instance.getBounds().contains(point) || isCovered(chosen.getElement())) {
        instance.easeTo({ center: point, duration: 400 });
      }
    }
  }, [selectedId, ready, pinSignature, interactive]);

  if (failed) {
    return (
      <div className={cn("flex items-center justify-center bg-surface-muted", className)}>
        {fallback ?? (
          <div className="flex max-w-xs flex-col items-center gap-2 p-6 text-center text-sm text-ink-muted">
            <MapPinOff className="size-6 text-ink-subtle" aria-hidden />
            The map couldn&apos;t load right now. Check your connection and try again.
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-label={label}
      className={cn("keepsake-map bg-surface-muted", onPick && "cursor-crosshair", className)}
    >
      {/* MapLibre styles its own element (position: relative), so it gets one
          that simply fills this box, whatever positioning the box uses. */}
      <div ref={container} className="size-full" />
    </div>
  );
}
