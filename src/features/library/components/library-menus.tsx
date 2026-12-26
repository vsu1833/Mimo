"use client";

import { ChevronDown, Ellipsis } from "lucide-react";
import { usePathname } from "next/navigation";
import {
  everythingSections,
  isActiveSection,
  libraryItem,
  putAwaySections,
  savedSections,
  shelfSections,
  type NavItem,
} from "@/components/shell/navigation";
import { Button, IconButton } from "@/components/ui/button";
import { DropdownMenu, type MenuEntry } from "@/components/ui/menu";
import { ITEM_TYPES, itemTypeMeta, type ItemType } from "@/features/library/item-types";
import { listHref, sectionHref, type ListParams } from "@/features/library/query";
import {
  getLibrarySection,
  librarySections,
  type LibrarySection,
} from "@/features/library/sections";
import { cn } from "@/lib/utils";

const SAVED = getLibrarySection("saved");

const sectionsOf = (items: NavItem[]) =>
  items.map(({ href }) => librarySections.find((section) => section.href === href)!);
const KINDS = sectionsOf(savedSections);
const SHELVES = sectionsOf(shelfSections);
const kindsWithPage = new Set<ItemType>(KINDS.flatMap(({ scope }) => scope?.types ?? []));

/**
 * The pages next to a list: every kind of save in Saved, every shelf in the
 * library. And what the menu says the list shows.
 */
export function typeMenu(
  section: LibrarySection,
  params: ListParams,
  counts: Partial<Record<ItemType, number>>,
) {
  const hint = (types: readonly ItemType[]) => {
    const count = types.reduce((sum, type) => sum + (counts[type] ?? 0), 0);
    return count ? String(count) : undefined;
  };
  const link = (target: LibrarySection, current: boolean): MenuEntry => ({
    label: target.label,
    icon: target.icon,
    href: sectionHref(target, params),
    hint: hint(target.scope?.types ?? []),
    current,
  });

  if (section.space === "library") {
    const items: MenuEntry[] = [
      { label: libraryItem.label, icon: libraryItem.icon, href: libraryItem.href },
      { type: "separator" },
      ...SHELVES.map((shelf) => link(shelf, shelf === section)),
    ];
    return { label: section.label, items };
  }

  const { type } = params;
  const showing =
    section.id === SAVED.id
      ? (KINDS.find(({ scope }) => type && scope?.types?.includes(type)) ?? null)
      : section;
  // Products, events and the like have no page: they're all saves, narrowed.
  const rest = ITEM_TYPES.filter(
    (one) => !kindsWithPage.has(one) && (counts[one] || (section.id === SAVED.id && type === one)),
  );
  const items: MenuEntry[] = [
    {
      label: "All types",
      icon: SAVED.icon,
      href: sectionHref(SAVED, params),
      current: section.id === SAVED.id && !type,
    },
    { type: "separator" },
    ...KINDS.map((kind) => link(kind, kind === showing)),
    ...(rest.length ? [{ type: "separator" } as const] : []),
    ...rest.map((one) => ({
      label: itemTypeMeta[one].plural,
      icon: itemTypeMeta[one].icon,
      href: listHref(SAVED.href, { ...params, type: one, page: 1 }),
      hint: hint([one]),
      current: section.id === SAVED.id && type === one,
    })),
  ];
  const label = showing?.label ?? (type ? itemTypeMeta[type].plural : "All types");
  return { label, items };
}

/**
 * What a list shows, and the way to the lists beside it. A phone has the row of
 * sections for that, so there it's only on Saved, for the kinds without a page.
 */
export function TypeMenu({
  section,
  params,
  counts,
}: {
  section: LibrarySection;
  params: ListParams;
  counts: Partial<Record<ItemType, number>>;
}) {
  const { label, items } = typeMenu(section, params, counts);
  const name = section.space === "library" ? "Shelf" : "Content type";
  return (
    <DropdownMenu
      label={name}
      items={items}
      className={cn(section.id !== SAVED.id && "max-md:hidden")}
      renderTrigger={(props) => (
        <Button
          {...props}
          variant="ghost"
          size="sm"
          aria-label={`${name}: ${label}`}
          className="px-2.5"
        >
          {label}
          <ChevronDown aria-hidden />
        </Button>
      )}
    />
  );
}

/** What goes for all of someone's things, and what was put away. A phone has them in its row. */
export function MoreMenu() {
  const pathname = usePathname();
  const entry = (item: NavItem) => ({ ...item, current: isActiveSection(pathname, item.href) });
  return (
    <DropdownMenu
      label="Everything you have"
      items={[
        ...everythingSections.map(entry),
        { type: "separator" },
        ...putAwaySections.map(entry),
      ]}
      className="max-md:hidden"
      renderTrigger={(props) => (
        <IconButton {...props} label="Everything you have" size="sm">
          <Ellipsis aria-hidden />
        </IconButton>
      )}
    />
  );
}
