"use client";

import { Share } from "lucide-react";
import { env } from "@/lib/env";
import { Button } from "./button";
import { useToast } from "./toast";

/** Passes on the link to one of our pages, given its path. */
export function useShare() {
  const toast = useToast();
  const address = (path: string) => new URL(path, env.NEXT_PUBLIC_APP_URL).toString();

  async function copy(path: string) {
    const url = address(path);
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: "Link copied", description: url, tone: "success" });
    } catch {
      toast({ title: "Couldn't copy the link", description: url, tone: "error" });
    }
  }

  /** The phone's own share sheet where there is one, and otherwise a copied link. */
  async function share(path: string, title: string) {
    try {
      if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title, url: address(path) });
        return;
      }
    } catch (error) {
      if ((error as Error)?.name === "AbortError") return;
    }
    await copy(path);
  }

  return { copy, share };
}

export function ShareButton({
  path,
  title,
  quiet = false,
}: {
  path: string;
  title: string;
  /** Beside a page's menu, where on a phone only its sign fits. */
  quiet?: boolean;
}) {
  const { share } = useShare();
  return (
    <Button
      variant={quiet ? "ghost" : "secondary"}
      className={quiet ? "max-sm:px-2.5" : undefined}
      onClick={() => void share(path, title)}
    >
      <Share aria-hidden />
      <span className={quiet ? "max-sm:sr-only" : undefined}>Share</span>
    </Button>
  );
}
