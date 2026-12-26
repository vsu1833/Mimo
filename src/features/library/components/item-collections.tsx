import { Folder, Globe, Plus } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { PanelGroup, panelLink, panelPill } from "@/components/layout/panel";
import { textLinkClasses } from "@/components/ui/button";
import { guidePath } from "@/features/guides/types";
import type { LibraryItem } from "@/features/library/types";
import { cn } from "@/lib/utils";

/**
 * Which of the user's collections hold a save, with a quick way to add it to
 * more, and in which of them others can see it.
 */
export function ItemCollections({ item, onAdd }: { item: LibraryItem; onAdd: () => void }) {
  return (
    <PanelGroup id="in-collections" label="In collections">
      <div className="flex flex-wrap items-center gap-2">
        {item.collections.map((collection) => (
          <Link
            key={collection.id}
            href={`/library/collections/${collection.id}` as Route}
            className={panelLink}
          >
            <Folder className="size-4 shrink-0" aria-hidden />
            <span className="truncate">{collection.name}</span>
          </Link>
        ))}
        <button
          type="button"
          onClick={onAdd}
          className={cn(
            panelPill,
            "gap-1.5 border-dashed px-3.5 hover:border-ink-subtle/60 hover:text-ink",
          )}
        >
          <Plus className="size-4" aria-hidden />
          {item.collections.length ? "Add to another" : "Add to a collection"}
        </button>
      </div>
      {item.shownIn?.length ? (
        <p className="mt-2.5 flex items-start gap-1.5 text-[0.8125rem] text-ink-muted">
          <Globe className="mt-[0.1875rem] size-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">
            Others see it in{" "}
            {item.shownIn.map(({ title, slug }, index) => (
              <Fragment key={slug}>
                {index ? ", " : null}
                <Link href={guidePath(slug) as Route} className={textLinkClasses}>
                  {title}
                </Link>
              </Fragment>
            ))}
          </span>
        </p>
      ) : null}
    </PanelGroup>
  );
}
