"use client";

import {
  Archive,
  Ellipsis,
  FolderPlus,
  Heart,
  LayoutGrid,
  Rows3,
  Share,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Avatar, AvatarStack } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, IconButton } from "@/components/ui/button";
import { CardGrid } from "@/components/ui/card-grid";
import { Chip } from "@/components/ui/chip";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Field, Input, Textarea } from "@/components/ui/input";
import { DropdownMenu } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { Rating } from "@/components/ui/rating";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { CardSkeleton, Skeleton } from "@/components/ui/skeleton";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import type { ItemMenuHandlers } from "@/features/library/components/item-menu";
import { LibraryCard } from "@/features/library/components/library-card";
import { LibraryRow } from "@/features/library/components/library-row";
import type { LibraryItem } from "@/features/library/types";
import { RecommendationCard } from "@/features/publishing/components/recommendation-card";
import { PersonCard } from "@/features/social/components/user-card";

const swatches = [
  ["canvas", "bg-canvas"],
  ["surface", "bg-surface"],
  ["surface-muted", "bg-surface-muted"],
  ["ink", "bg-ink"],
  ["ink-muted", "bg-ink-muted"],
  ["line", "bg-line"],
  ["accent", "bg-accent"],
  ["accent-soft", "bg-accent-soft"],
  ["sage", "bg-sage"],
  ["star", "bg-star"],
  ["danger", "bg-danger"],
] as const;

const SAMPLE_DATE = "2026-12-01T10:00:00Z";

function sample(
  type: LibraryItem["type"],
  title: string,
  values: Partial<LibraryItem> = {},
): LibraryItem {
  return {
    id: `sample-${type}`,
    type,
    title,
    description: null,
    originalUrl: null,
    canonicalUrl: null,
    source: null,
    thumbnailUrl: null,
    metadata: {},
    notes: null,
    review: null,
    origin: "library",
    favorite: false,
    status: "saved",
    rating: null,
    completedOn: null,
    archivedAt: null,
    deletedAt: null,
    createdAt: SAMPLE_DATE,
    updatedAt: SAMPLE_DATE,
    files: [],
    enrichment: { status: "ready", error: null },
    lockedFields: [],
    tags: [],
    collections: [],
    // Not a real save, so it opens nothing.
    pending: false,
    ...values,
  };
}

/** One of each card treatment, side by side. */
const sampleItems = [
  sample("recipe", "Cardamom buns", { thumbnailUrl: "/fixtures/recipe-buns.jpg", favorite: true }),
  sample("movie", "Paper Moons", {
    thumbnailUrl: "/fixtures/film-paper-moons.jpg",
    status: "completed",
    rating: 9,
  }),
  sample("place", "Café Lumen", { thumbnailUrl: "/fixtures/place-cafe-lumen.jpg" }),
  sample("quote", "Attention is the beginning of devotion.", {
    description: "Attention is the beginning of devotion.",
  }),
  sample("note", "Sunday in Lisbon", {
    description: "Coffee first, then the river. Bring cash, and the good umbrella.",
  }),
];
const noop = () => {};
/** Every action does nothing here. */
const noHandlers = new Proxy({} as ItemMenuHandlers, {
  get: (_, name) => (name === "collection" ? undefined : noop),
});

export function DesignSystemShowcase() {
  const toast = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [segment, setSegment] = useState<"grid" | "list">("grid");
  const [chip, setChip] = useState("All");
  const [search, setSearch] = useState("");

  return (
    <div className="mt-8 grid gap-14">
      <Section
        title="Color tokens"
        note="Each token has a tuned value for light and dark; toggle the theme to compare."
      >
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-6 lg:grid-cols-11">
          {swatches.map(([name, className]) => (
            <div key={name}>
              <div className={`h-16 rounded-control border border-line ${className}`} />
              <p className="mt-1.5 font-mono text-[0.6875rem] text-ink-muted">{name}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section
        title="Typography"
        note="Geist everywhere. Instrument Serif only for the wordmark, quotes and the titles of public stories."
      >
        <div className="grid gap-3">
          <p className="text-display-xl">Display XL</p>
          <p className="text-display-lg">Display Large</p>
          <p className="text-display-md">Display Medium</p>
          <p className="text-display-sm">Display Small</p>
          <p className="font-serif text-display-lg font-normal">A story&apos;s title</p>
          <p className="max-w-xl text-[0.9375rem] leading-relaxed">
            Body text is set in Geist at 15px with relaxed leading for comfortable reading.{" "}
            <span className="text-ink-muted">Muted text carries metadata.</span>
          </p>
        </div>
      </Section>

      <Section title="Buttons">
        <Row>
          <Button>Primary</Button>
          <Button variant="accent">Accent</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
          <Button disabled>Disabled</Button>
        </Row>
        <Row>
          <Button size="sm">Small</Button>
          <Button size="md">Medium</Button>
          <Button size="lg">Large</Button>
          <IconButton label="Favorite" variant="secondary">
            <Heart aria-hidden />
          </IconButton>
          <IconButton label="Share">
            <Share aria-hidden />
          </IconButton>
          <div className="rounded-control bg-surface-sunken p-3">
            <IconButton label="More" variant="overlay" size="sm">
              <Ellipsis aria-hidden />
            </IconButton>
          </div>
        </Row>
      </Section>

      <Section title="Inputs">
        <div className="grid max-w-xl gap-5">
          <Field label="Title" hint="Shown on your public post.">
            {(props) => <Input {...props} placeholder="Brown butter miso pasta" />}
          </Field>
          <Field label="Link" error="Enter a full link starting with https://">
            {(props) => <Input {...props} defaultValue="miso pasta" />}
          </Field>
          <Field label="Note">
            {(props) => <Textarea {...props} placeholder="Why did you save this?" />}
          </Field>
          <SearchField
            aria-label="Search your saves"
            placeholder="Search your saves"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onClear={() => setSearch("")}
          />
        </div>
      </Section>

      <Section title="Menus, tooltips and toggles">
        <Row>
          <DropdownMenu
            label="Item actions"
            align="start"
            renderTrigger={(props) => (
              <Button {...props} variant="secondary">
                Open menu
              </Button>
            )}
            items={[
              { type: "label", label: "Organize" },
              { label: "Add to collection", icon: FolderPlus },
              { label: "Share", icon: Share },
              { label: "Archive", icon: Archive, disabled: true, hint: "Soon" },
              { type: "separator" },
              {
                label: "Delete",
                icon: Trash2,
                tone: "danger",
                onSelect: () => setConfirmOpen(true),
              },
            ]}
          />
          <Tooltip label="Tooltips appear on hover and focus">
            <Button variant="ghost">Hover me</Button>
          </Tooltip>
          <SegmentedControl
            label="Layout"
            value={segment}
            onChange={setSegment}
            options={[
              { value: "grid", label: "Grid", icon: LayoutGrid },
              { value: "list", label: "List", icon: Rows3 },
            ]}
          />
        </Row>
        <Row>
          {["All", "Recipes", "Places", "Books"].map((name) => (
            <Chip key={name} active={chip === name} onClick={() => setChip(name)}>
              {name}
            </Chip>
          ))}
        </Row>
      </Section>

      <Section title="Messages in place">
        <Notice tone="info">Your map is still a draft. Only you can see it.</Notice>
        <Notice tone="success">Your password is updated.</Notice>
        <Notice tone="warning">
          2 places are no longer shared, so visitors don&apos;t see them.
        </Notice>
        <Notice tone="error">Couldn&apos;t save. Check your connection and try again.</Notice>
      </Section>

      <Section title="Dialogs and toasts">
        <Row>
          <Button variant="secondary" onClick={() => setDialogOpen(true)}>
            Open dialog
          </Button>
          <Button variant="secondary" onClick={() => setConfirmOpen(true)}>
            Confirm dialog
          </Button>
          <Button
            variant="secondary"
            onClick={() => toast({ title: "Saved to Weeknight dinners", tone: "success" })}
          >
            Success toast
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              toast({ title: "Heads up", description: "Informational toasts carry context." })
            }
          >
            Info toast
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              toast({
                title: "Couldn't save",
                description: "Check your connection.",
                tone: "error",
              })
            }
          >
            Error toast
          </Button>
        </Row>
        <Dialog
          open={dialogOpen}
          onClose={() => setDialogOpen(false)}
          title="A considered dialog"
          description="Native <dialog> with focus trapping, Escape to close, and a bottom sheet on phones."
          footer={
            <>
              <Button variant="secondary" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={() => setDialogOpen(false)}>Done</Button>
            </>
          }
        >
          <Field label="Collection name">
            {(props) => <Input {...props} placeholder="Lisbon, slowly" />}
          </Field>
        </Dialog>
        <ConfirmDialog
          open={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          onConfirm={() => toast({ title: "Demo only", description: "Nothing was deleted." })}
          title="Delete this save?"
          description="It will be removed from your library and any collections. This can't be undone."
          confirmLabel="Delete"
          tone="danger"
        />
      </Section>

      <Section title="Badges, avatars and ratings">
        <Row>
          <Badge>Neutral</Badge>
          <Badge tone="accent">Accent</Badge>
          <Badge tone="sage">Visited</Badge>
          <Badge tone="outline">Outline</Badge>
        </Row>
        <Row>
          <Avatar name="Ava Moreno" size="xs" />
          <Avatar name="Noor Haddad" size="sm" />
          <Avatar name="Jun Park" size="md" />
          <Avatar name="Lena Vogel" size="lg" />
          <AvatarStack
            people={[{ name: "Ava Moreno" }, { name: "Noor Haddad" }, { name: "Jun Park" }]}
          />
        </Row>
        <Row>
          <Rating value={9} size="md" />
          <Rating value={7} />
        </Row>
      </Section>

      <Section title="Tabs">
        <Tabs
          label="Example tabs"
          items={[
            {
              value: "a",
              label: "Taste Board",
              content: <p className="text-sm text-ink-muted">Underline tabs for page sections.</p>,
            },
            {
              value: "b",
              label: "Collections",
              count: 3,
              content: <p className="text-sm text-ink-muted">Second panel.</p>,
            },
          ]}
        />
        <Tabs
          className="mt-6"
          variant="pill"
          label="Example pill tabs"
          items={[
            { value: "a", label: "Week", content: null },
            { value: "b", label: "Month", content: null },
            { value: "c", label: "All time", content: null },
          ]}
        />
      </Section>

      <Section
        title="Library cards"
        note="Every one as tall as what it shows, and words set in type."
      >
        <CardGrid layout="masonry">
          {sampleItems.map((item) => (
            <LibraryCard key={item.id} item={item} wall="masonry" handlers={noHandlers} />
          ))}
        </CardGrid>
        <div className="divide-y divide-line border-y border-line">
          {sampleItems.slice(0, 3).map((item) => (
            <LibraryRow key={item.id} item={item} handlers={noHandlers} />
          ))}
        </div>
      </Section>

      <Section title="Posts and people">
        <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-5">
          {sampleItems.slice(0, 4).map((item, index) => (
            <RecommendationCard
              key={item.id}
              showAuthor
              recommendation={{
                id: item.id,
                type: item.type,
                title: item.title,
                caption: index === 0 ? "Worth getting up early for." : null,
                description: item.description,
                rating: item.rating,
                experience: item.rating ? "completed" : null,
                sourceUrl: null,
                source: null,
                details: {},
                publishedAt: SAMPLE_DATE,
                cover: item.thumbnailUrl
                  ? { src: item.thumbnailUrl, width: null, height: null }
                  : null,
                author: { username: "noor_makes", displayName: "Noor Haddad", avatarUrl: null },
                featuredPosition: null,
              }}
            />
          ))}
        </div>
        <PersonCard
          viewerId={null}
          person={{
            id: "sample-person",
            username: "noor_makes",
            displayName: "Noor Haddad",
            bio: "Ceramics, long walks and other people's kitchens.",
            location: "Porto",
            avatarUrl: null,
            interests: ["design", "food"],
            sharedInterests: ["design", "food"],
            followers: 48,
            recommendations: 21,
            isFollowing: false,
            followsYou: false,
            previews: sampleItems.flatMap((item) =>
              item.thumbnailUrl ? [{ src: item.thumbnailUrl, width: null, height: null }] : [],
            ),
          }}
        />
      </Section>

      <Section title="Loading, empty and error states">
        <div className="grid gap-6 lg:grid-cols-3">
          <div>
            <Skeleton className="h-4 w-1/2" />
            <div className="mt-4 grid grid-cols-2 gap-4">
              <CardSkeleton aspect="aspect-[4/5]" />
              <CardSkeleton />
            </div>
          </div>
          <EmptyState
            icon={Sparkles}
            title="Nothing here yet"
            description="Empty states explain what belongs here and how to start."
            action={<Button variant="secondary">Save something</Button>}
          />
          <ErrorState action={<Button variant="secondary">Retry</Button>} />
        </div>
      </Section>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="min-w-0">
      <div className="mb-6 border-b border-line pb-3">
        <h2 className="text-display-sm">{title}</h2>
        {note ? <p className="mt-1 text-sm text-ink-muted">{note}</p> : null}
      </div>
      <div className="grid gap-5 [&>*]:min-w-0">{children}</div>
    </section>
  );
}

function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3">{children}</div>;
}
