import { MapPinned } from "lucide-react";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { OwnerBar } from "@/features/social/components/owner-bar";
import type { MapPage } from "../data";
import { MapList } from "./map-list";
import { NewMapButton } from "./new-map";

/** The Maps tab: someone's published maps, never drafts. */
export function ProfileMaps({
  username,
  page,
  own,
}: {
  username: string;
  page: MapPage;
  /** On the owner's own profile page, with ways to manage them. */
  own?: boolean;
}) {
  if (!page.maps.length) {
    return own ? (
      <EmptyState
        icon={MapPinned}
        title="Publish your first map"
        description="Put places you love on a map people can explore: your favourite cafés, a weekend by the sea. Your own map stays private."
        action={
          <>
            <NewMapButton variant="secondary" />
            <Link href="/profile/maps" className={buttonClasses({ variant: "ghost" })}>
              Your drafts
            </Link>
          </>
        }
      />
    ) : (
      <EmptyState
        icon={MapPinned}
        title="No maps yet"
        description={`Maps @${username} publishes will appear here.`}
      />
    );
  }
  return (
    <>
      {own ? (
        <OwnerBar
          action={
            <Link
              href="/profile/maps"
              className={buttonClasses({ variant: "secondary", size: "sm" })}
            >
              Manage
            </Link>
          }
        >
          Anyone can open these.
        </OwnerBar>
      ) : null}
      <MapList initial={page} source={{ kind: "profile", username }} />
    </>
  );
}
