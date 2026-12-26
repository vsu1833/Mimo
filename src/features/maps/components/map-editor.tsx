"use client";

import { Copy, ExternalLink, EyeOff, MapPin, MapPinOff, Trash2, Undo2, Unlink } from "lucide-react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { underEditorBar } from "@/components/layout/editor-bar";
import { BackLink } from "@/components/layout/page-header";
import { textLinkClasses } from "@/components/ui/button";
import type { MenuEntry } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { useToast } from "@/components/ui/toast";
import { EntryPicker, type PickerKind } from "@/features/guides/components/entry-picker";
import {
  CoverPanel,
  editorColumns,
  PreviewFrame,
  StoryBar,
  StoryFields,
  StoryParts,
  type EditorMode,
  type EditorWords,
} from "@/features/guides/components/guide-editor-parts";
import {
  addEntry,
  draftFrom,
  groupEntries,
  replaceEntry,
  sameDraft,
  toSaveInput,
  visibleEntries,
  type GuideDraft,
} from "@/features/guides/draft";
import type { GuideAuthor, GuideSource } from "@/features/guides/types";
import { PlaceMap } from "@/features/places/components/place-map";
import { LocationSharingDialog } from "@/features/publishing/components/location-sharing";
import { recommendationByline } from "@/features/publishing/public-details";
import type { PublicRecommendation } from "@/features/publishing/types";
import { callAction, unreachable } from "@/lib/call-action";
import { pluralize } from "@/lib/format";
import { LEAVE, useUnsavedWarning } from "@/lib/use-unsaved-warning";
import { cn } from "@/lib/utils";
import {
  deleteMap,
  findPlaces,
  newMapCoverPath,
  saveMap,
  setMapCover,
  setMapStatus,
} from "../actions";
import { mergeLocations } from "../locations";
import {
  MAP_DESCRIPTION_MAX,
  MAP_GROUP_DESCRIPTION_MAX,
  MAP_GROUPS_MAX,
  MAP_PLACES_MAX,
  MAP_TITLE_MAX,
} from "../schema";
import { mapStops } from "../stops";
import { MAP_COVERS_BUCKET } from "../storage";
import { mapPath, type Locations, type OwnMap } from "../types";
import { useShareMap } from "../use-share-map";
import { DeleteMapDialog } from "./map-actions";
import { MapCover } from "./map-card";
import { MapView } from "./map-view";
import { MapInfoFields } from "./new-map";

const WORDS: EditorWords = {
  whole: "map",
  item: "place",
  items: "places",
  group: "Group",
  groupExample: "Group name, such as By the beach",
  ungrouped: "Not in a group",
  readers: "visitors",
};

type Picking = { sectionId: string | null; replaceId?: string };
type Source = { saves: GuideSource[]; locations: Locations };

const infoFrom = (map: OwnMap) => ({
  category: map.category,
  destination: map.destination ?? "",
});
const sameInfo = (a: ReturnType<typeof infoFrom>, b: ReturnType<typeof infoFrom>) =>
  a.category === b.category && a.destination === b.destination;

/** What the server says about where the map's and the owner's places are. */
function knownLocations(current: Locations, map: OwnMap, source: Source): Locations {
  const mine = source.saves.flatMap((save) => save.recommendation?.id ?? []);
  const here = map.entries.flatMap((entry) => entry.publicationId ?? []);
  return mergeLocations(mergeLocations(current, mine, source.locations), here, map.locations);
}

/**
 * Edits a map: what it's about, its cover, groups, places, notes and order.
 * Changes are kept here until Save, which sends them together, so visitors
 * never see a half-edited map. The preview is the real page component, fed
 * with the unsaved draft.
 *
 * A place can be added whether or not its location is shared; without one it's
 * listed but not pinned. Only the person who recommended it can share it, so
 * that's offered here for the owner's own places alone.
 */
export function MapEditor({
  map,
  source,
  author,
  initialMode = "edit",
}: {
  map: OwnMap;
  /** The owner's saved places. */
  source: Source;
  author: GuideAuthor;
  initialMode?: EditorMode;
}) {
  const toast = useToast();
  const router = useRouter();
  const { copy } = useShareMap();
  const [server, setServer] = useState(map);
  const [draft, setDraft] = useState<GuideDraft>(() => draftFrom(map));
  const [info, setInfo] = useState(() => infoFrom(map));
  const [locations, setLocations] = useState(() => knownLocations({}, map, source));
  const [mode, setMode] = useState<EditorMode>(initialMode);
  const [picking, setPicking] = useState<Picking | null>(null);
  const [locating, setLocating] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, startAction] = useTransition();

  const dirty = !sameDraft(draft, draftFrom(server)) || !sameInfo(info, infoFrom(server));
  const live = server.status === "published";
  const added = new Set(draft.entries.flatMap((entry) => entry.publicationId ?? []));
  const visible = visibleEntries(draft);
  const missing = draft.entries.length - visible.length;
  const unpinned = visible.filter((entry) => !locations[entry.recommendation.id]).length;
  const stops = mapStops({ sections: draft.sections, entries: visible, locations }).flatMap(
    (group) => group.stops,
  );
  useUnsavedWarning(dirty);

  // Newer server data (after a refresh). Unsaved edits win, and keep the
  // revision they started from so a clash is noticed when saving.
  const [previous, setPrevious] = useState({ map, source });
  if (previous.map !== map || previous.source !== source) {
    setPrevious({ map, source });
    setServer(dirty ? { ...map, revision: server.revision } : map);
    setLocations(knownLocations(locations, map, source));
    if (!dirty) {
      setDraft(draftFrom(map));
      setInfo(infoFrom(map));
    }
  }

  /** Saves the draft. Resolves to the saved map, or null if it wasn't saved. */
  async function save(): Promise<OwnMap | null> {
    if (!dirty) return server;
    setError(null);
    const submitted = { draft, info };
    const result = await saveMap(server.id, {
      ...toSaveInput(draft, server.revision),
      ...info,
    }).catch(unreachable);
    if (!result.ok) {
      setError(result.error);
      setMode("edit");
      toast({
        title: "Couldn't save",
        description: result.error,
        tone: "error",
        action: result.conflict
          ? { label: "Reload", onClick: () => window.location.reload() }
          : undefined,
      });
      return null;
    }
    setServer(result.map);
    // Anything typed while saving stays, as unsaved changes.
    setDraft((current) => (current === submitted.draft ? draftFrom(result.map) : current));
    setInfo((current) => (current === submitted.info ? infoFrom(result.map) : current));
    return result.map;
  }

  const onSave = () =>
    startAction(async () => {
      if (await save()) {
        toast({
          title: live ? "Saved" : "Draft saved",
          description: live ? "Your public map is up to date." : "Only you can see it.",
          tone: "success",
        });
      }
    });

  const publish = () =>
    startAction(async () => {
      const saved = await save();
      if (!saved) return;
      const result = await setMapStatus(server.id, "published").catch(unreachable);
      if (!result.ok) {
        toast({ title: "Couldn't publish", description: result.error, tone: "error" });
        return;
      }
      toast({
        title: "Published",
        description: "Anyone can find it in Community Maps and on your profile.",
        tone: "success",
        action: { label: "Copy link", onClick: () => void copy(saved.slug) },
      });
    });

  const unpublish = () =>
    startAction(async () => {
      const result = await setMapStatus(server.id, "unpublished").catch(unreachable);
      toast(
        result.ok
          ? {
              title: "Unpublished",
              description: "It's no longer public. Everything in it is kept.",
            }
          : { title: "That didn't work", description: result.error, tone: "error" },
      );
    });

  const remove = () =>
    startAction(async () => {
      const result = await deleteMap(server.id).catch(unreachable);
      if (!result.ok) {
        toast({ title: "Couldn't delete it", description: result.error, tone: "error" });
        return;
      }
      toast({ title: "Map deleted" });
      router.push("/profile/maps");
    });

  const add = (places: PublicRecommendation[]) => {
    if (!picking) return;
    if (picking.replaceId) {
      setDraft(replaceEntry(draft, picking.replaceId, places[0], crypto.randomUUID()));
      setPicking(null);
      return;
    }
    setDraft((current) =>
      places
        .slice(0, MAP_PLACES_MAX - current.entries.length)
        .reduce(
          (next, place) => addEntry(next, place, crypto.randomUUID(), picking.sectionId),
          current,
        ),
    );
  };

  const picker: PickerKind = {
    title: "Add places",
    description: "Only places someone has shared can be on a map. Each keeps its own author.",
    whole: "map",
    items: "places",
    sourceTab: "Saved places",
    sourceEmpty: "You haven't saved any places yet.",
    search: async (input) => {
      const result = await callAction(() => findPlaces(input));
      if (result.ok) {
        const ids = result.recommendations.map((place) => place.id);
        setLocations((current) => mergeLocations(current, ids, result.locations));
      }
      return result;
    },
    describe: (place) =>
      [
        recommendationByline("place", place.details),
        `by ${place.author.displayName}`,
        locations[place.id] ? "can be pinned" : "location not shared",
      ]
        .filter(Boolean)
        .join(" · "),
  };

  /** Whether a place gets a pin, and what its owner can do about it. */
  const locationState = (place: PublicRecommendation) => {
    const own = place.author.username === author.username;
    const shared = Boolean(locations[place.id]);
    return (
      <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-[0.8125rem] text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          {shared ? (
            <MapPin className="size-3.5 shrink-0 text-sage" aria-hidden />
          ) : (
            <MapPinOff className="size-3.5 shrink-0" aria-hidden />
          )}
          {shared
            ? "On the map"
            : own
              ? "Not on the map: you haven't shared its location."
              : `Not on the map: only ${place.author.displayName} can share its location.`}
        </span>
        {own ? (
          <button
            type="button"
            onClick={() => setLocating(place.id)}
            className={cn(textLinkClasses, "py-1")}
          >
            {shared ? "Change" : "Share its location"}
            <span className="sr-only"> for {place.title}</span>
          </button>
        ) : null}
      </p>
    );
  };

  const menu: MenuEntry[] = [
    ...(dirty
      ? ([
          {
            label: "Discard changes",
            icon: Undo2,
            onSelect: () => {
              setDraft(draftFrom(server));
              setInfo(infoFrom(server));
              setError(null);
            },
          },
          { type: "separator" },
        ] satisfies MenuEntry[])
      : []),
    ...(live
      ? ([
          {
            label: "View public page",
            icon: ExternalLink,
            onSelect: () => {
              if (!dirty || window.confirm(LEAVE)) router.push(mapPath(server.slug) as Route);
            },
          },
          { label: "Copy link", icon: Copy, onSelect: () => void copy(server.slug) },
          { label: "Unpublish", icon: EyeOff, onSelect: unpublish },
          { type: "separator" },
        ] satisfies MenuEntry[])
      : []),
    { label: "Delete map", icon: Trash2, tone: "danger", onSelect: () => setDeleting(true) },
  ];

  return (
    <>
      <h1 className="sr-only">Edit {draft.title.trim() || "your map"}</h1>
      <StoryBar
        back={
          <BackLink href="/profile/maps">
            <span className="max-sm:sr-only">Your maps</span>
          </BackLink>
        }
        live={live}
        dirty={dirty}
        busy={busy}
        mode={mode}
        onMode={setMode}
        ready={visible.length > 0}
        menu={menu}
        onSave={onSave}
        onPublish={publish}
      />

      {mode === "preview" ? (
        <PreviewFrame words={WORDS} live={live} dirty={dirty}>
          <MapView
            linked={false}
            map={{
              title: draft.title.trim() || "Untitled map",
              description: draft.description.trim() || null,
              category: info.category,
              destination: info.destination.trim() || null,
              author,
              publishedAt: server.publishedAt,
              updatedAt: server.updatedAt,
              cover: server.cover,
              previews: groupEntries(draft.sections, visible).flatMap((group) =>
                group.entries.flatMap((entry) => entry.recommendation.cover?.src ?? []),
              ),
              sections: draft.sections.map((section) => ({
                ...section,
                title: section.title.trim() || "Untitled group",
                description: section.description?.trim() || null,
              })),
              entries: visible,
              locations,
            }}
          />
        </PreviewFrame>
      ) : (
        <div className={editorColumns}>
          <div className="grid min-w-0 gap-5">
            {error ? <Notice tone="error">{error}</Notice> : null}
            <StoryFields
              words={WORDS}
              draft={draft}
              onChange={setDraft}
              max={{ title: MAP_TITLE_MAX, description: MAP_DESCRIPTION_MAX }}
              descriptionPlaceholder="What these places have in common, and who they're for"
            />
            <MapInfoFields
              category={info.category}
              destination={info.destination}
              onChange={(change) => setInfo({ ...info, ...change })}
            />
            {missing ? (
              <Notice tone="warning" icon={Unlink}>
                {missing === 1
                  ? "1 place is no longer shared publicly, so visitors don't see it."
                  : `${missing} places are no longer shared publicly, so visitors don't see them.`}{" "}
                Remove or replace {missing === 1 ? "it" : "them"} below. Anything you leave comes
                back if it&apos;s published again.
              </Notice>
            ) : null}
          </div>

          <aside
            className={cn(
              "grid min-w-0 gap-6 lg:col-start-2 lg:row-span-2 lg:row-start-1",
              underEditorBar,
            )}
          >
            {stops.length ? (
              <div>
                <div className="relative h-56 overflow-hidden rounded-card border border-line lg:h-64">
                  <PlaceMap
                    embedded
                    label="Your map so far"
                    places={stops.flatMap(({ number, location, recommendation }) =>
                      location
                        ? [
                            {
                              id: recommendation.id,
                              title: recommendation.title,
                              ...location,
                              group: "other" as const,
                              visited: false,
                              number,
                            },
                          ]
                        : [],
                    )}
                    onSelect={(id) => {
                      const row = document.getElementById(`entry-${id}`);
                      row?.scrollIntoView({ block: "center", behavior: "smooth" });
                      row?.focus({ preventScroll: true });
                    }}
                    className="absolute inset-0"
                  />
                </div>
                <p className="mt-2 text-[0.8125rem] leading-relaxed text-ink-muted">
                  {unpinned
                    ? `${pluralize(unpinned, "place")} will be listed without a pin. A place is only pinned when the person who shared it shows where it is.`
                    : stops.length === 1
                      ? "The place is on the map."
                      : `All ${stops.length} places are on the map.`}
                </p>
              </div>
            ) : null}
            <CoverPanel
              guide={server}
              words={WORDS}
              bucket={MAP_COVERS_BUCKET}
              newPath={(id, ext) => newMapCoverPath(id, ext)}
              onApply={async (cover) => {
                const result = await callAction(() => setMapCover(server.id, cover));
                if (!result.ok) return result.error;
                // Only the cover changed; keep the revision this draft is based on.
                setServer((current) => ({ ...result.map, revision: current.revision }));
                return null;
              }}
            >
              <MapCover map={{ cover: server.cover, previews: server.previews }} />
            </CoverPanel>
          </aside>

          <StoryParts
            words={WORDS}
            draft={draft}
            onChange={setDraft}
            onPick={setPicking}
            owner={author.username}
            extra={locationState}
            numbered
            max={{
              parts: MAP_GROUPS_MAX,
              title: MAP_TITLE_MAX,
              description: MAP_GROUP_DESCRIPTION_MAX,
            }}
          />
        </div>
      )}

      <EntryPicker
        kind={picker}
        open={Boolean(picking)}
        onClose={() => setPicking(null)}
        source={{ name: "Your saved places", saves: source.saves, hasMore: false }}
        added={added}
        full={!picking?.replaceId && draft.entries.length >= MAP_PLACES_MAX}
        replacing={Boolean(picking?.replaceId)}
        onAdd={add}
      />
      <LocationSharingDialog
        publicationId={locating}
        onClose={() => setLocating(null)}
        onChange={(location) => {
          if (!locating) return;
          setLocations((current) =>
            mergeLocations(current, [locating], location ? { [locating]: location } : {}),
          );
        }}
      />
      <DeleteMapDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        onConfirm={remove}
        title={server.title}
      />
    </>
  );
}
