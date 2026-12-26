"use client";

import { usePathname } from "next/navigation";
import { TabLinks } from "@/components/ui/tab-links";
import { COMMUNITY_PATH, FOLLOWING_PATH, OWN_POSTS_PATH } from "../paths";

const TABS = [
  { href: COMMUNITY_PATH, label: "Discover" },
  { href: FOLLOWING_PATH, label: "Following" },
  { href: OWN_POSTS_PATH, label: "Your posts" },
];

export function CommunityTabs({ className }: { className?: string }) {
  const pathname = usePathname();
  return (
    <TabLinks
      label="Community"
      className={className}
      items={TABS.map((tab) => ({ ...tab, active: tab.href === pathname }))}
    />
  );
}
