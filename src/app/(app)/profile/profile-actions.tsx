"use client";

import {
  Ellipsis,
  ExternalLink,
  Folder,
  Globe,
  KeyRound,
  LogOut,
  MapPinned,
  Pencil,
  Settings,
  UserRound,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { buttonClasses, IconButton } from "@/components/ui/button";
import { DropdownMenu } from "@/components/ui/menu";
import { signOut } from "@/features/auth/actions";
import { ShareProfileButton } from "@/features/social/components/share-profile-button";

export function ProfileActions({ username }: { username: string }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const publicPath = `/u/${username}` as const;

  return (
    <>
      <Link href="/profile/edit" className={buttonClasses({ variant: "secondary" })}>
        <Pencil aria-hidden />
        Edit profile
      </Link>
      <ShareProfileButton username={username} iconOnly />
      <DropdownMenu
        label="More profile options"
        renderTrigger={(props) => (
          <IconButton {...props} label="More profile options" variant="secondary">
            <Ellipsis aria-hidden />
          </IconButton>
        )}
        items={[
          {
            label: "View public profile",
            icon: ExternalLink,
            onSelect: () => router.push(publicPath),
          },
          {
            label: "Your posts",
            icon: Globe,
            onSelect: () => router.push("/community/yours"),
          },
          {
            label: "Your collections",
            icon: Folder,
            onSelect: () => router.push("/library/collections"),
          },
          {
            label: "Your maps",
            icon: MapPinned,
            onSelect: () => router.push("/profile/maps"),
          },
          {
            label: "Followers",
            icon: Users,
            onSelect: () => router.push("/profile/followers"),
          },
          {
            label: "Following",
            icon: UserRound,
            onSelect: () => router.push("/profile/following"),
          },
          {
            label: "Settings",
            icon: Settings,
            onSelect: () => router.push("/settings"),
          },
          {
            label: "Change password",
            icon: KeyRound,
            onSelect: () => router.push("/update-password"),
          },
          { type: "separator" },
          {
            label: "Log out",
            icon: LogOut,
            tone: "danger",
            onSelect: () => startTransition(() => signOut()),
          },
        ]}
      />
    </>
  );
}
