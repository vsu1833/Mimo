import { Folder } from "lucide-react";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { NewCollectionButton } from "@/features/library/components/new-collection-button";
import { OwnerBar } from "@/features/social/components/owner-bar";
import type { GuidePage } from "../data";
import { GuideList } from "./guide-list";

/** The Collections tab: all of someone's public collections, and nothing about private ones. */
export function ProfileGuides({
  username,
  page,
  own,
}: {
  username: string;
  page: GuidePage;
  /** On the owner's own profile page, with ways to manage them. */
  own?: boolean;
}) {
  if (!page.guides.length) {
    return own ? (
      <EmptyState
        icon={Folder}
        title="No public collections yet"
        description="The best cafés in town, films for a rainy Sunday: collections you make are public unless you choose Private, and appear here by themselves."
        action={
          <>
            <NewCollectionButton className={buttonClasses()} />
            <Link href="/library/collections" className={buttonClasses({ variant: "secondary" })}>
              Your collections
            </Link>
          </>
        }
      />
    ) : (
      <EmptyState
        icon={Folder}
        title="No collections yet"
        description={`Public collections by @${username} will appear here.`}
      />
    );
  }
  return (
    <>
      {own ? (
        <OwnerBar
          action={
            <Link
              href="/library/collections"
              className={buttonClasses({ variant: "secondary", size: "sm" })}
            >
              Manage
            </Link>
          }
        >
          Anyone can open these. Your private collections aren&apos;t here.
        </OwnerBar>
      ) : null}
      <GuideList initial={page.guides} hasMore={page.hasMore} username={username} />
    </>
  );
}
