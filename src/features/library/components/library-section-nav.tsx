"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  everythingSections,
  isActiveSection,
  putAwaySections,
  spaceSections,
  type NavItem,
} from "@/components/shell/navigation";
import { textTabClasses } from "@/components/ui/chip";
import { DropdownMenu } from "@/components/ui/menu";
import { ScrollRow } from "@/components/ui/scroll-row";
import type { LibrarySpace } from "@/features/library/sections";

const NAMES: Record<LibrarySpace, string> = {
  saved: "Kinds of saves",
  library: "Shelves of your library",
  everything: "Everything you have",
};

/**
 * The pages next to this one in a row on a phone, which has no room for menus
 * beside a list, and what goes for all of someone's things under More.
 */
export function LibrarySectionNav({ space }: { space: LibrarySpace }) {
  const pathname = usePathname();
  const entry = (item: NavItem) => ({ ...item, current: isActiveSection(pathname, item.href) });

  return (
    <nav
      aria-label={NAMES[space]}
      className="-mx-4 -mt-2 mb-3 flex items-center border-b border-line px-1.5 pb-2 sm:-mx-5 sm:px-2.5 md:hidden"
    >
      <ScrollRow className="min-w-0 items-center fade-x pr-8">
        {spaceSections[space].map(({ href, label }) => {
          const active = isActiveSection(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={textTabClasses(active)}
            >
              {label}
            </Link>
          );
        })}
      </ScrollRow>
      {space === "everything" ? null : (
        <DropdownMenu
          label="Everything you have"
          items={[
            ...everythingSections.map(entry),
            { type: "separator" },
            ...putAwaySections.map(entry),
          ]}
          className="ml-auto shrink-0"
          renderTrigger={(props) => (
            <button {...props} type="button" className={textTabClasses(false)}>
              More
              <ChevronDown aria-hidden />
            </button>
          )}
        />
      )}
    </nav>
  );
}
