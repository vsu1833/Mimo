"use client";

import type { Route } from "next";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { itemHref } from "@/features/library/item-href";
import { SAVED_PATH } from "@/features/library/paths";
import type { SaveStart } from "../types";

export function OneMoment() {
  return (
    <p role="status" className="py-10 text-sm text-ink-muted">
      One moment…
    </p>
  );
}

const SaveDialog = dynamic(() => import("./save-dialog").then((module) => module.SaveDialog), {
  ssr: false,
  loading: OneMoment,
});

/**
 * The Save window with what another app handed over. What was saved is shown
 * next, on its own page; nobody has to look for it.
 */
export function FromElsewhere({ start }: { start: SaveStart }) {
  const router = useRouter();
  const [left, setLeft] = useState(false);
  const saved = useRef<Route | null>(null);
  if (left) return <OneMoment />;
  return (
    <SaveDialog
      start={start}
      onSaved={({ type, id }) => {
        saved.current = itemHref(type, id);
      }}
      onClose={(to) => {
        setLeft(true);
        // Going back leads to where they came from, not to this window again.
        router.replace(to ?? saved.current ?? SAVED_PATH);
      }}
    />
  );
}
