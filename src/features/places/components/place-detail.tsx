"use client";

import {
  Clock,
  Globe,
  Link2,
  MapPin,
  MapPinned,
  Map as MapIcon,
  Navigation,
  Phone,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useState, type ReactNode } from "react";
import { BackLink, PageBar } from "@/components/layout/page-header";
import { Panel, PanelHead, PanelRow, PanelRows } from "@/components/layout/panel";
import { Stage, type Slide } from "@/components/layout/stage";
import { Button, buttonClasses } from "@/components/ui/button";
import { FoldedText } from "@/components/ui/folded-text";
import { KindPill } from "@/features/library/components/kind-pill";
import {
  DetailActions,
  DetailPicture,
  EmptyPart,
  OrganizeSection,
  useCoverUpload,
  useTracker,
} from "@/features/library/components/tracker-controls";
import { YourNotes } from "@/features/library/components/your-notes";
import { itemDetails } from "@/features/library/details";
import {
  itemHost,
  itemImage,
  thumbnailCredit,
  thumbnailSize,
  type LibraryItem,
} from "@/features/library/types";
import { YourReview } from "@/features/reviews/components/your-review";
import { YourTake } from "@/features/reviews/components/your-take";
import {
  directionsUrl,
  placeArea,
  placeCoordinates,
  placeGroup,
  telHref,
  websiteHref,
  websiteLabel,
} from "../location";
import { PlaceMap } from "./place-map";

const PlaceEditor = dynamic(() => import("./place-editor").then((m) => m.PlaceEditor));
const LocationPicker = dynamic(() => import("./location-picker").then((m) => m.LocationPicker));

/**
 * A saved place: its photo and where it is on the stage, and in the panel how
 * to get there, whether you've been, and what you and others think of it.
 */
export function PlaceDetail({
  item,
  notes,
  others,
}: {
  item: LibraryItem;
  /** What AI made of the page it was saved from. */
  notes: ReactNode;
  others: ReactNode;
}) {
  const tracker = useTracker(item);
  const cover = useCoverUpload(item);
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState(false);
  const [slide, setSlide] = useState<string | null>(null);
  const details = itemDetails(item);
  const str = (key: string) => (typeof details[key] === "string" ? (details[key] as string) : null);

  const category = str("place_category");
  const area = placeArea(details);
  const address = str("address");
  const hours = str("hours");
  const coords = placeCoordinates(details);
  const directions = directionsUrl(item.title, details);
  const website = websiteHref(str("website"));
  const phone = str("phone");
  const tel = telHref(phone);
  const size = thumbnailSize(item);
  const original = item.canonicalUrl ?? item.originalUrl;

  const where = [address, address && area && address.includes(area) ? null : area]
    .filter(Boolean)
    .join("\n");
  const known = Boolean(address || hours || phone || website);

  const photo: Slide = {
    key: "photo",
    name: "Photo",
    content: (
      <DetailPicture
        item={item}
        cover={cover}
        alt={item.title}
        ratio={size ? Math.max(0.65, Math.min(1.9, size.width / size.height)) : 4 / 3}
        credit={thumbnailCredit(item)}
        placeholder={<MapPin className="size-7" strokeWidth={1.5} aria-hidden />}
      />
    ),
  };
  const map: Slide | null = coords && {
    key: "map",
    name: "Map",
    content: (
      <div className="relative w-full lg:h-full">
        <PlaceMap
          embedded
          label={`Map showing ${item.title}`}
          places={[
            {
              id: item.id,
              title: item.title,
              lat: coords.lat,
              lng: coords.lng,
              group: placeGroup(category),
              visited: tracker.status === "completed",
            },
          ]}
          selectedId={item.id}
          className="aspect-[4/3] w-full overflow-hidden rounded-panel border border-line sm:aspect-[16/9] lg:aspect-auto lg:h-full"
        />
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setPicking(true)}
          className="absolute top-2.5 left-2.5 z-10 bg-surface-raised"
        >
          <MapPinned aria-hidden />
          Move the pin
        </Button>
      </div>
    ),
  };
  // Without a photo, where it is says more than an empty frame.
  const slides = map ? (itemImage(item) ? [photo, map] : [map, photo]) : [photo];

  return (
    <>
      {cover.field}
      <Stage
        label={`About ${item.title}`}
        slides={slides}
        shown={slide}
        onShow={setSlide}
        bar={
          <PageBar back={<BackLink href="/library/places">Places</BackLink>}>
            <DetailActions
              item={item}
              tracker={tracker}
              noun="place"
              backHref="/library/places"
              onEdit={() => setEditing(true)}
              onCover={cover.choose}
            />
          </PageBar>
        }
      >
        <Panel>
          <PanelHead
            title={item.title}
            kind={<KindPill type="place" label={category ?? undefined} />}
            facts={[area]}
          >
            {directions || tel || website ? (
              <div className="mt-5 flex flex-wrap items-center gap-2">
                {directions ? (
                  <a
                    href={directions}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={buttonClasses({ className: "max-sm:flex-1" })}
                  >
                    <Navigation aria-hidden />
                    Directions
                  </a>
                ) : null}
                {tel ? (
                  <a href={tel} className={buttonClasses({ variant: "secondary" })}>
                    <Phone aria-hidden />
                    Call
                  </a>
                ) : null}
                {website ? (
                  <a
                    href={website}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className={buttonClasses({ variant: "secondary" })}
                  >
                    <Globe aria-hidden />
                    Website
                  </a>
                ) : null}
              </div>
            ) : null}
            <YourTake type="place" value={tracker} onChange={tracker.change} className="mt-6" />
          </PanelHead>

          {item.description ? (
            <div className="py-7">
              <FoldedText textClassName="text-ink-muted">{item.description}</FoldedText>
            </div>
          ) : null}

          <div>
            <PanelRows>
              {where ? <PanelRow icon={MapPin}>{where}</PanelRow> : null}
              {hours ? <PanelRow icon={Clock}>{hours}</PanelRow> : null}
              {phone ? (
                <PanelRow icon={Phone} href={tel ?? undefined}>
                  {phone}
                </PanelRow>
              ) : null}
              {website ? (
                <PanelRow icon={Globe} href={website}>
                  {websiteLabel(website)}
                </PanelRow>
              ) : null}
              {map ? (
                <PanelRow icon={MapIcon} onClick={() => setSlide("map")}>
                  See it on the map
                </PanelRow>
              ) : null}
              {original ? (
                <PanelRow icon={Link2} href={original}>
                  Original on {item.source ?? itemHost(item) ?? "the source site"}
                </PanelRow>
              ) : null}
            </PanelRows>
            {known && coords ? null : (
              <div className="grid gap-1 pt-3 pb-7">
                {known ? null : (
                  <EmptyPart
                    text="No address or contact details yet."
                    action="Add them"
                    onAction={() => setEditing(true)}
                  />
                )}
                {coords ? null : (
                  <EmptyPart
                    text={`It isn't on your map yet.${
                      directions ? " Directions use its address instead." : ""
                    }`}
                    action="Put it on the map"
                    onAction={() => setPicking(true)}
                  />
                )}
              </div>
            )}
          </div>

          {notes}

          <div className="grid gap-7 pt-7 pb-10">
            <OrganizeSection item={item} />
            <YourReview item={item} progress={tracker} />
            {others}
            <YourNotes
              item={item}
              placeholder="What to order, who told you about it, when it's best to go…"
            />
          </div>
        </Panel>
      </Stage>

      {editing ? <PlaceEditor item={item} onClose={() => setEditing(false)} /> : null}
      {picking ? (
        <LocationPicker
          item={item}
          initial={coords}
          group={placeGroup(category)}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </>
  );
}
