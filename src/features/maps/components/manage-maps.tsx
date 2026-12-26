"use client";

import {
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  MapPinned,
  MapPinOff,
  Pencil,
  Trash2,
  Unlink,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { buttonClasses } from "@/components/ui/button";
import { CardGrid } from "@/components/ui/card-grid";
import { Day } from "@/components/ui/day";
import { EmptyState } from "@/components/ui/empty-state";
import type { MenuEntry } from "@/components/ui/menu";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useToast } from "@/components/ui/toast";
import { ManageTile, TileNote } from "@/features/guides/components/manage-tile";
import { callAction } from "@/lib/call-action";
import { pluralize } from "@/lib/format";
import { deleteMap, setMapStatus } from "../actions";
import { mapEditorPath, mapPath, type MapStatus, type OwnMapSummary } from "../types";
import { useShareMap } from "../use-share-map";
import { DeleteMapDialog } from "./map-actions";
import { MapCover, mapFacts } from "./map-card";
import { NewMapButton } from "./new-map";

type Filter = "all" | MapStatus;

/** The owner's maps, drafts and published, with everything to manage them. */
export function ManageMaps({ maps }: { maps: OwnMapSummary[] }) {
  const toast = useToast();
  const router = useRouter();
  const { copy } = useShareMap();
  const [filter, setFilter] = useState<Filter>("all");
  const [deleting, setDeleting] = useState<OwnMapSummary | null>(null);
  const [, startAction] = useTransition();

  if (!maps.length) {
    return (
      <EmptyState
        className="mt-8"
        icon={MapPinned}
        title="No maps yet"
        description="Gather places you and others have shared into a map: the best cafés in town, a weekend by the sea. Nothing is public until you publish."
        action={
          <>
            <NewMapButton />
            <Link href="/maps" className={buttonClasses({ variant: "secondary" })}>
              See what others made
            </Link>
          </>
        }
      />
    );
  }

  const count = (status: MapStatus) => maps.filter((map) => map.status === status).length;
  const shown = maps.filter((map) => filter === "all" || map.status === filter);

  const unpublish = (map: OwnMapSummary) =>
    startAction(async () => {
      const result = await callAction(() => setMapStatus(map.id, "unpublished"));
      toast(
        result.ok
          ? {
              title: "Unpublished",
              description: "It's no longer public. Everything in it is kept.",
            }
          : { title: "That didn't work", description: result.error, tone: "error" },
      );
    });
  const remove = (map: OwnMapSummary) =>
    startAction(async () => {
      const result = await callAction(() => deleteMap(map.id));
      toast(
        result.ok
          ? { title: "Map deleted" }
          : { title: "Couldn't delete it", description: result.error, tone: "error" },
      );
    });

  const menu = (map: OwnMapSummary): MenuEntry[] => {
    const open = (path: string) => () => router.push(path as Route);
    const edit = mapEditorPath(map.id);
    return [
      { label: "Edit", icon: Pencil, onSelect: open(edit) },
      ...(map.status === "published"
        ? ([
            { label: "View public page", icon: ExternalLink, onSelect: open(mapPath(map.slug)) },
            { label: "Copy link", icon: Copy, onSelect: () => void copy(map.slug) },
            { label: "Unpublish", icon: EyeOff, onSelect: () => unpublish(map) },
          ] satisfies MenuEntry[])
        : ([
            {
              label: map.publishedAt ? "Preview and publish again" : "Preview and publish",
              icon: map.publishedAt ? Globe : Eye,
              onSelect: open(`${edit}?view=preview`),
            },
          ] satisfies MenuEntry[])),
      { type: "separator" },
      {
        label: "Delete permanently",
        icon: Trash2,
        tone: "danger",
        onSelect: () => setDeleting(map),
      },
    ];
  };

  return (
    <>
      <SegmentedControl
        className="mt-5 mb-6"
        label="Show"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "all", label: `All (${maps.length})` },
          { value: "published", label: `Public (${count("published")})` },
          { value: "unpublished", label: `Drafts (${count("unpublished")})` },
        ]}
      />
      {shown.length ? (
        <CardGrid layout="tiles" list heading="Your maps">
          {shown.map((map) => (
            <ManageTile
              key={map.id}
              title={map.title}
              href={mapEditorPath(map.id)}
              live={map.status === "published"}
              cover={<MapCover map={map} />}
              menu={menu(map)}
              facts={
                <>
                  {mapFacts(map)} · Edited <Day at={map.updatedAt} />
                </>
              }
            >
              {map.count > map.pinned ? (
                <TileNote icon={MapPinOff}>
                  {pluralize(map.count - map.pinned, "place")} without a shared location
                </TileNote>
              ) : null}
              {map.unavailable ? (
                <TileNote icon={Unlink} tone="warning">
                  {pluralize(map.unavailable, "place")} no longer shared publicly
                </TileNote>
              ) : null}
            </ManageTile>
          ))}
        </CardGrid>
      ) : (
        <p className="mt-10 text-center text-sm text-ink-muted">Nothing here.</p>
      )}
      <DeleteMapDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove(deleting)}
        title={deleting?.title ?? ""}
      />
    </>
  );
}
