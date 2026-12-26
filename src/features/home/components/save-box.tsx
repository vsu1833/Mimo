"use client";

import { Search } from "lucide-react";
import { useSaveDialog } from "@/components/shell/save-dialog";
import { buttonClasses } from "@/components/ui/button";
import { ADD_KINDS, FIND_KINDS, FIND_TYPES } from "@/features/save/kinds";

/** Notes and quotes have a place of their own beside this. */
const BRING = ["link", "image", "pdf"] as const;

/** Where saving starts: say what it is, and find it. */
export function SaveBox() {
  const openSave = useSaveDialog();
  return (
    <section aria-labelledby="save-box" className="min-w-0">
      <h2 id="save-box" className="text-display-md">
        What would you like to keep?
      </h2>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => openSave({ find: "all" })}
        className="mt-3.5 flex h-12 w-full items-center gap-3 rounded-control border border-line-strong bg-surface px-3.5 text-left text-[0.9375rem] text-ink-subtle transition-colors hover:border-ink-subtle/60 sm:mt-4"
      >
        <Search className="size-[1.125rem] shrink-0" strokeWidth={1.75} aria-hidden />
        <span className="truncate">
          Paste a link, or type a name
          <span className="max-sm:sr-only">: a movie, a book, a place</span>…
        </span>
      </button>
      <ul className="-mx-4 mt-3 scrollbar-none flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
        {FIND_TYPES.map((type) => {
          const { noun, icon: Icon } = FIND_KINDS[type];
          return (
            <li key={type}>
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label={`Find a ${noun}`}
                onClick={() => openSave({ find: type })}
                className={buttonClasses({
                  variant: "secondary",
                  size: "sm",
                  className: "rounded-full",
                })}
              >
                <Icon className="text-ink-subtle" aria-hidden />
                {noun[0].toUpperCase() + noun.slice(1)}
              </button>
            </li>
          );
        })}
        {/* These stay together when there's no room for them beside the rest. */}
        <li className="flex sm:-ml-1">
          {BRING.map((type) => (
            <button
              key={type}
              type="button"
              aria-haspopup="dialog"
              aria-label={ADD_KINDS[type].title}
              onClick={() => openSave({ add: type })}
              className={buttonClasses({
                variant: "ghost",
                size: "sm",
                className: "rounded-full px-2.5",
              })}
            >
              {ADD_KINDS[type].label}
            </button>
          ))}
        </li>
      </ul>
    </section>
  );
}
