"use client";

import { MapPin } from "lucide-react";
import type { PlaceItem } from "@/features/content/types";
import { cn } from "@/lib/utils";

/**
 * Map PLACEHOLDER. No map provider is connected yet, so this draws an
 * abstract canvas and positions pins by projecting each place's real
 * coordinates into its bounds. It's clearly labelled so it isn't mistaken
 * for a working map; swap it for a provider-backed map later.
 */
export function MapCanvas({
  places,
  selectedId,
  onSelect,
  className,
}: {
  places: PlaceItem[];
  selectedId?: string;
  onSelect: (id: string) => void;
  className?: string;
}) {
  const lats = places.map((p) => p.coordinates.lat);
  const lngs = places.map((p) => p.coordinates.lng);
  const [minLat, maxLat] = [Math.min(...lats), Math.max(...lats)];
  const [minLng, maxLng] = [Math.min(...lngs), Math.max(...lngs)];
  const project = (lat: number, lng: number) => ({
    // Keep pins clear of the edges, the top label and the bottom preview card.
    x: 8 + ((lng - minLng) / (maxLng - minLng || 1)) * 84,
    y: 24 + ((maxLat - lat) / (maxLat - minLat || 1)) * 40,
  });

  return (
    <div
      className={cn(
        "relative overflow-hidden bg-[#ece5d8] dark:bg-[#1d1a17]",
        // Dotted grid suggests cartography without imitating real streets.
        "[background-image:radial-gradient(circle,rgb(31_27_22/0.12)_1px,transparent_1.2px)] [background-size:22px_22px] dark:[background-image:radial-gradient(circle,rgb(255_245_235/0.08)_1px,transparent_1.2px)]",
        className,
      )}
    >
      <svg
        aria-hidden
        className="absolute inset-0 size-full"
        preserveAspectRatio="none"
        viewBox="0 0 100 100"
      >
        <path
          d="M0 88 C 20 80, 35 92, 55 86 S 85 78, 100 84 V100 H0 Z"
          className="fill-[#c9d6d8] dark:fill-[#1f2a2d]"
        />
        <path
          d="M8 20 C 30 30, 45 10, 70 26 S 92 40, 100 30"
          className="fill-none stroke-[#dcd2c2] dark:stroke-[#2b2622]"
          strokeWidth="0.6"
        />
        <path
          d="M0 55 C 25 48, 40 66, 62 52 S 88 44, 100 58"
          className="fill-none stroke-[#dcd2c2] dark:stroke-[#2b2622]"
          strokeWidth="0.6"
        />
      </svg>

      <ul className="absolute inset-0">
        {places.map((place) => {
          const { x, y } = project(place.coordinates.lat, place.coordinates.lng);
          const selected = place.id === selectedId;
          return (
            <li
              key={place.id}
              className="absolute"
              style={{ left: `${x}%`, top: `${y}%`, zIndex: selected ? 2 : 1 }}
            >
              <button
                type="button"
                onClick={() => onSelect(place.id)}
                aria-pressed={selected}
                aria-label={`${place.title}, ${place.neighborhood}`}
                className="group/pin flex -translate-x-1/2 -translate-y-full flex-col items-center"
              >
                <span
                  className={cn(
                    "mb-1 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap shadow-2 transition-all duration-200",
                    selected
                      ? "bg-ink text-canvas"
                      : "bg-surface-raised text-ink opacity-0 group-hover/pin:opacity-100 group-focus-visible/pin:opacity-100",
                  )}
                >
                  {place.title}
                </span>
                <span
                  className={cn(
                    "flex items-center justify-center rounded-full border-2 border-surface-raised shadow-2 transition-transform duration-200 ease-spring",
                    place.status === "visited"
                      ? "bg-sage text-white dark:text-canvas"
                      : "bg-accent text-accent-ink",
                    selected ? "size-10 scale-110" : "size-8 group-hover/pin:scale-110",
                  )}
                >
                  <MapPin className="size-4" aria-hidden />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
