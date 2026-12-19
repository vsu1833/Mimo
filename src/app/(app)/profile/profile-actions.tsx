"use client";

import { Ellipsis, ExternalLink, KeyRound, LogOut, Pencil, Share } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { buttonClasses, IconButton } from "@/components/ui/button";
import { DropdownMenu } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { signOut } from "@/features/auth/actions";
import { env } from "@/lib/env";

export function ProfileActions({ username }: { username: string }) {
  const toast = useToast();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const publicPath = `/u/${username}` as const;

  const share = async () => {
    const url = new URL(publicPath, env.NEXT_PUBLIC_APP_URL).toString();
    try {
      if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title: `@${username} on Keepsake`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast({ title: "Profile link copied", description: url, tone: "success" });
    } catch (error) {
      if ((error as Error)?.name === "AbortError") return;
      toast({ title: "Couldn't copy the link", description: url, tone: "error" });
    }
  };

  return (
    <>
      <Link href="/profile/edit" className={buttonClasses({ variant: "secondary" })}>
        <Pencil aria-hidden />
        Edit profile
      </Link>
      <IconButton label="Share profile" variant="secondary" onClick={share}>
        <Share aria-hidden />
      </IconButton>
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
