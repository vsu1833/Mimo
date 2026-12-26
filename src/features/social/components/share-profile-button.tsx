"use client";

import { Share } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { useShare } from "@/components/ui/share-button";
import { APP_NAME } from "@/config/name";
import { profilePath } from "../people";

/** Copies a public profile's link, or opens the device's share sheet. */
export function useShareProfile() {
  const { share } = useShare();
  return (username: string) => share(profilePath(username), `@${username} on ${APP_NAME}`);
}

export function ShareProfileButton({
  username,
  iconOnly = false,
}: {
  username: string;
  iconOnly?: boolean;
}) {
  const share = useShareProfile();
  if (iconOnly) {
    return (
      <IconButton label="Share profile" variant="secondary" onClick={() => void share(username)}>
        <Share aria-hidden />
      </IconButton>
    );
  }
  return (
    <Button variant="secondary" onClick={() => void share(username)}>
      <Share aria-hidden />
      Share
    </Button>
  );
}
