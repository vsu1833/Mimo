"use client";

import { usePathname } from "next/navigation";
import { ChipLink } from "@/components/ui/chip";
import { librarySections } from "@/features/library/sections";

/**
 * Library sub-navigation as a scrollable chip row across all screen sizes.
 */
export function LibrarySectionNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Library sections"
      className="-mx-4 scrollbar-none flex gap-2 overflow-x-auto fade-x px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:[mask-image:none] lg:px-0"
    >
      {librarySections.map((section) => {
        const Icon = section.icon;
        return (
          <ChipLink key={section.id} href={section.href} active={pathname === section.href}>
            <Icon aria-hidden />
            {section.label}
          </ChipLink>
        );
      })}
    </nav>
  );
}
