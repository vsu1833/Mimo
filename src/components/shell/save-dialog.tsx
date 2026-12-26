"use client";

import type { Route } from "next";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { ItemType } from "@/features/library/item-types";
import { DraftsContext, type Drafts } from "@/features/save/drafts";
import { pasted } from "@/features/save/handed-over";
import type { AddType, SaveStart } from "@/features/save/types";

const loadDialog = () =>
  import("@/features/save/components/save-dialog").then((module) => module.SaveDialog);
const SaveDialog = dynamic(loadDialog, { ssr: false });

/** What was saved; `existing` when it was in the library already. */
export interface SavedResult {
  type: ItemType;
  id: string;
  existing: boolean;
  /** The post about it, when it was shared too. */
  post?: string;
}

type OpenSave = (
  start?: SaveStart | AddType | unknown,
  onSaved?: (saved: SavedResult) => void,
) => void;

const SaveDialogContext = createContext<OpenSave | null>(null);

const ADD_TYPES: readonly unknown[] = ["link", "note", "quote", "image", "pdf"];
const EVERYTHING: SaveStart = { find: "all" };

function toStart(start: unknown): SaveStart {
  if (ADD_TYPES.includes(start)) return { add: start as AddType };
  if (start && typeof start === "object" && ("find" in start || "add" in start)) {
    return start as SaveStart;
  }
  return EVERYTHING;
}

/**
 * Lets any component open the save dialog: searching everything, one type
 * (`{ find: "movie", query }`), or straight at a form (`{ add: "note" }`).
 * Safe to pass straight to `onClick` (the event is ignored). `onSaved` hears
 * what was saved, for a page that shows it right away.
 */
export function useSaveDialog() {
  const open = useContext(SaveDialogContext);
  if (!open) throw new Error("useSaveDialog must be used inside <SaveDialogProvider>");
  return open;
}

/** Where something pasted is meant to go: into a field, or into the window that's open. */
const takesPaste = (target: EventTarget | null) =>
  (target instanceof Element &&
    target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) ||
  document.querySelector("dialog[open]");

export function SaveDialogProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [drafts] = useState<Drafts>(() => new Map());
  // Each open mounts a fresh dialog; what was typed but not saved comes back.
  const [session, setSession] = useState<{
    id: number;
    start: SaveStart;
    onSaved?: (saved: SavedResult) => void;
  } | null>(null);
  const open = useCallback<OpenSave>((start, onSaved) => {
    setSession((current) => current ?? { id: Date.now(), start: toStart(start), onSaved });
  }, []);

  useEffect(() => {
    // Copy a link, come here, paste it: that's all it takes, on any page.
    const onPaste = (event: ClipboardEvent) => {
      const { clipboardData: data } = event;
      if (!data || event.defaultPrevented || takesPaste(event.target)) return;
      const start = pasted([...data.files], data.getData("text"));
      if (!start) return;
      event.preventDefault();
      open(start);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [open]);

  useEffect(() => {
    // Fetched once the page has settled, so it's there when it's wanted.
    if (!("requestIdleCallback" in window)) return;
    const idle = window.requestIdleCallback(() => void loadDialog(), { timeout: 4000 });
    return () => window.cancelIdleCallback(idle);
  }, []);

  return (
    <SaveDialogContext value={open}>
      <DraftsContext value={drafts}>
        {children}
        {session ? (
          <SaveDialog
            key={session.id}
            start={session.start}
            onSaved={session.onSaved}
            onClose={(to?: Route) => {
              setSession(null);
              if (to) router.push(to);
            }}
          />
        ) : null}
      </DraftsContext>
    </SaveDialogContext>
  );
}
