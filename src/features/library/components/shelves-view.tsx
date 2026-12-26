"use client";

import { Globe, Search } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { SectionHeader } from "@/components/layout/page-header";
import { useSaveDialog } from "@/components/shell/save-dialog";
import { Button } from "@/components/ui/button";
import { CardPicture } from "@/components/ui/card-picture";
import { Photo } from "@/components/ui/photo";
import { Rating } from "@/components/ui/rating";
import { wholeCard } from "@/components/ui/whole-card";
import { itemHref, shelfHref } from "@/features/library/item-href";
import { itemTypeMeta, statusLabel, type LibraryType } from "@/features/library/item-types";
import { SHELF_GRID, shelfSummary, type Shelf, type Shelves } from "@/features/library/shelves";
import { itemImage, type LibraryItem } from "@/features/library/types";
import { UnderWayRow } from "@/features/media/components/under-way";
import { reviewQuestion } from "@/features/reviews/words";
import { FIND_KINDS } from "@/features/save/kinds";
import { formatFullDate } from "@/lib/format";
import { cn } from "@/lib/utils";

/** The way to put something on any shelf. A phone has the Save button for that. */
export function FindToAdd() {
  const openSave = useSaveDialog();
  return (
    <Button
      variant="secondary"
      onClick={() => openSave({ find: "all" })}
      aria-haspopup="dialog"
      className="mr-1.5 max-md:hidden"
    >
      <Search aria-hidden />
      Find something to add
    </Button>
  );
}

/** The shelves, and where someone is with what's on them. */
export function ShelvesView({ shelves, underWay, next, lately }: Shelves) {
  return (
    <div className="mt-6 grid gap-10 sm:gap-12">
      {underWay.length ? (
        <Part id="under-way" title="In progress">
          <UnderWayRow items={underWay} />
        </Part>
      ) : null}

      <section aria-label="Shelves">
        <ul className={SHELF_GRID}>
          {shelves.map((shelf) => (
            <li key={shelf.type} className="min-w-0">
              <ShelfTile shelf={shelf} />
            </li>
          ))}
        </ul>
      </section>

      {next.length ? (
        <Part id="up-next" title="Up next">
          <div className="@container">
            <ul className="grid grid-cols-3 gap-x-3 gap-y-5 @xl:grid-cols-4 @xl:gap-x-4 @3xl:grid-cols-6 @5xl:grid-cols-8 @xl:@max-3xl:[&>*:nth-child(n+5)]:hidden @max-xl:[&>*:nth-child(n+7)]:hidden @3xl:@max-5xl:[&>*:nth-child(n+7)]:hidden">
              {next.map((item) => (
                <li key={item.id} className="min-w-0">
                  <NextUp item={item} />
                </li>
              ))}
            </ul>
          </div>
        </Part>
      ) : null}

      {lately.length ? (
        <Part id="lately" title="Lately">
          <div className="@container">
            <ul className="grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-3">
              {lately.map((item) => (
                <li key={item.id} className="min-w-0">
                  <Finished item={item} />
                </li>
              ))}
            </ul>
          </div>
        </Part>
      ) : null}
    </div>
  );
}

function Part({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <SectionHeader id={id} title={title} />
      {children}
    </section>
  );
}

const COVERS = 4;

/** One shelf: what was put on it last, and how much there is. */
function ShelfTile({ shelf: { type, counts, covers } }: { shelf: Shelf }) {
  const openSave = useSaveDialog();
  const { plural, icon: Icon } = itemTypeMeta[type];
  const empty = counts.total === 0;
  return (
    <div className="group/shelf relative">
      {empty ? (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => openSave({ find: type })}
          className="relative z-10 flex aspect-[2/1] w-full items-center justify-center gap-2 rounded-card border border-dashed border-line-strong px-2 text-sm text-ink-muted transition-colors hover:border-ink-subtle hover:text-ink sm:aspect-[8/3]"
        >
          <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          Find a {FIND_KINDS[type].noun}
        </button>
      ) : (
        <div aria-hidden className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
          {Array.from({ length: COVERS }, (_, index) => (
            <span
              key={index}
              className="relative aspect-[2/3] overflow-hidden rounded-[0.375rem] bg-surface-muted max-sm:last:hidden"
            >
              <Photo
                src={covers[index]}
                fill
                sizes="(min-width: 768px) 8vw, (min-width: 640px) 12vw, 16vw"
                className="object-cover transition-opacity duration-150 group-hover/shelf:opacity-90"
              />
            </span>
          ))}
        </div>
      )}
      <h2 className="mt-2.5 text-[0.9375rem]">
        <Link href={shelfHref(type)} className={wholeCard}>
          {plural}
        </Link>
      </h2>
      <p className="mt-0.5 text-[0.8125rem] text-ink-muted tabular-nums">
        {shelfSummary(type, counts) || (empty ? "Nothing here yet" : `${counts.total} in all`)}
      </p>
    </div>
  );
}

/** Something they want to watch, read, play, visit or cook. */
function NextUp({ item }: { item: LibraryItem }) {
  return (
    <article className="group/card relative">
      <CardPicture
        src={itemImage(item)}
        title={item.title}
        shape="cover"
        sizes="(min-width: 1024px) 10vw, (min-width: 640px) 20vw, 30vw"
      />
      <h3 className="mt-2 line-clamp-2 text-[0.8125rem] leading-snug font-medium text-ink">
        <Link href={itemHref(item.type, item.id)} className={wholeCard}>
          {item.title}
        </Link>
      </h3>
      <p className="mt-0.5 truncate text-xs text-ink-muted">{itemTypeMeta[item.type].label}</p>
    </article>
  );
}

/** Something they've been through, with what they thought of it or the question. */
function Finished({ item }: { item: LibraryItem }) {
  const Icon = itemTypeMeta[item.type].icon;
  const page = itemHref(item.type, item.id);
  const said = item.review ?? (item.rating ? null : reviewQuestion(item.type as LibraryType));
  return (
    <article className="relative flex h-full gap-3.5 rounded-card border border-line bg-surface p-3 transition-colors hover:border-line-strong">
      <span className="relative flex h-24 w-16 shrink-0 items-center justify-center overflow-hidden rounded-[0.375rem] bg-surface-muted text-ink-subtle">
        <Photo
          src={itemImage(item)}
          fill
          sizes="64px"
          className="object-cover"
          instead={<Icon className="size-5" aria-hidden />}
        />
      </span>
      <div className="min-w-0 flex-1 py-0.5">
        <h3 className="line-clamp-1 text-sm font-medium text-ink">
          <Link
            // Straight to where it can be answered.
            href={(item.review ? page : `${page}#your-review`) as Route}
            className={wholeCard}
          >
            {item.title}
          </Link>
        </h3>
        <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[0.8125rem] text-ink-muted">
          {item.rating ? <Rating value={item.rating} /> : null}
          <span className="truncate">
            {[
              statusLabel(item.type, item.status),
              item.completedOn ? formatFullDate(item.completedOn) : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          {item.publication?.status === "published" ? (
            <span title="Shared with Community" className="shrink-0 text-ink-subtle">
              <Globe className="size-3.5" aria-hidden />
              <span className="sr-only">Shared with Community</span>
            </span>
          ) : null}
        </p>
        {said ? (
          <p
            className={cn(
              "mt-1.5 line-clamp-2 text-[0.8125rem] leading-relaxed text-pretty",
              item.review ? "text-ink" : "text-ink-subtle",
            )}
          >
            {said}
          </p>
        ) : null}
      </div>
    </article>
  );
}
