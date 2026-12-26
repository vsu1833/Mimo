"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { DialogPanel, DialogSurface } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import type { FieldErrors } from "@/features/auth/schemas";
import { showProcessed } from "@/features/enrichment/actions";
import { itemHref } from "@/features/library/item-href";
import type { ItemType } from "@/features/library/item-types";
import type { LookupType } from "@/features/lookup/types";
import { recommendationPath } from "@/features/publishing/types";
import type { Take } from "@/features/reviews/schema";
import type { ShareResult } from "@/features/reviews/share";
import type { FindType, SaveStart, Suggestion } from "../types";
import { ByHandForm } from "./by-hand-form";
import { FileForm } from "./file-form";
import { Finder } from "./finder";
import { FoundReview } from "./found-review";
import { LinkForm } from "./link-form";
import { PlaceForm, type PlaceValues } from "./place-form";
import { PlaceReview } from "./place-review";
import { TextForm } from "./text-form";

type Step =
  | { at: "find" }
  | { at: "review"; item: Suggestion }
  | { at: "by-hand"; type: LookupType; name: string }
  | {
      at: "place";
      start: Partial<PlaceValues>;
      take?: Take;
      errors?: FieldErrors;
      item: Extract<Suggestion, { type: "place" }> | null;
    }
  | { at: "link"; url?: string; name?: string }
  | { at: "note" | "quote"; text?: string }
  | { at: "image" | "pdf"; file?: File };

const firstStep = (start: SaveStart): Step =>
  "find" in start
    ? { at: "find" }
    : start.add === "link"
      ? { at: "link", url: start.url, name: start.title }
      : start.add === "note" || start.add === "quote"
        ? { at: start.add, text: start.text }
        : { at: start.add, file: start.file };

/**
 * Save anything: find it by name or paste its link, look at it, save it. Notes,
 * quotes, pictures and PDFs have a short form each. Everything is private.
 */
export function SaveDialog({
  start,
  onClose: leave,
  onSaved,
}: {
  start: SaveStart;
  /** Closed, to look at something of theirs instead, if it says where. */
  onClose: (to?: Route) => void;
  /** Hears what was saved, before the window closes. */
  onSaved?: (saved: { type: ItemType; id: string; existing: boolean; post?: string }) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [step, setStep] = useState<Step>(() => firstStep(start));
  const [scope, setScope] = useState<FindType | "all">("find" in start ? start.find : "all");
  const [query, setQuery] = useState("find" in start ? (start.query ?? "") : "");
  const reviewing = "find" in start && Boolean(start.review);
  const search = useRef<HTMLInputElement>(null);

  const onClose = () => leave();
  const back = () => setStep({ at: "find" });
  const finding = step.at === "find";
  const found = useRef(finding);
  useEffect(() => {
    // Coming back to the search continues where it was left.
    if (finding && !found.current) search.current?.focus();
    found.current = finding;
  }, [finding]);

  function saved(type: ItemType, result: Saved) {
    const { id, title, existing = false, updated, photoLater, post, warning } = result;
    const name = `“${short(title)}”`;
    onSaved?.({ type, id, existing, post: post ?? undefined });
    onClose();
    if (photoLater) setTimeout(() => void showProcessed().catch(() => {}), PHOTO_LATER_MS);
    toast({
      tone: existing && !updated && !post ? "info" : "success",
      title: post
        ? `Shared ${name} with Community`
        : updated
          ? `Updated ${name} in your library`
          : existing
            ? `${name} is already in your library`
            : `Saved ${name}`,
      duration: 6000,
      action: post
        ? { label: "View post", onClick: () => router.push(recommendationPath(post)) }
        : { label: "View", onClick: () => router.push(itemHref(type, id)) },
    });
    if (warning) {
      toast({
        tone: post ? "info" : "error",
        title: post ? "One thing about your post" : "It wasn't shared",
        description: warning,
        duration: 9000,
      });
    }
  }

  return (
    // Hung from the top, so the search box stays put while the list grows.
    <DialogSurface
      open
      onClose={onClose}
      size="lg"
      className="max-sm:h-[90dvh] sm:mt-[8dvh] sm:mb-auto"
    >
      <div
        onPaste={(event) => {
          // A screenshot pasted anywhere here is what's being saved.
          const file = [...event.clipboardData.files].find((one) => one.type.startsWith("image/"));
          if (!file || (step.at !== "find" && step.at !== "image")) return;
          event.preventDefault();
          setStep({ at: "image", file });
        }}
      >
        {/* Kept while something is looked at, so going back finds the same list. */}
        <DialogPanel
          title={reviewing ? "What do you want to review?" : "Save something"}
          hidden={!finding}
        >
          <Finder
            reviewing={reviewing}
            scope={scope}
            query={query}
            inputRef={search}
            onScope={setScope}
            onQuery={setQuery}
            onChoose={(item) => setStep({ at: "review", item })}
            onLink={(url) => setStep({ at: "link", url })}
            onOwn={(href) => leave(href as Route)}
            onAdd={(type) => setStep(firstStep({ add: type }))}
            onByHand={(type, name) =>
              setStep(
                type === "place"
                  ? { at: "place", start: { title: name }, item: null }
                  : { at: "by-hand", type, name },
              )
            }
          />
        </DialogPanel>

        {step.at === "review" && step.item.type === "place" ? (
          <PlaceReview
            reviewing={reviewing}
            place={step.item.found}
            onBack={back}
            onClose={onClose}
            onSaved={(result) => saved("place", result)}
            onEdit={(values, take, errors) => {
              if (step.item.type === "place") {
                setStep({ at: "place", start: values, take, errors, item: step.item });
              }
            }}
          />
        ) : step.at === "review" && step.item.type !== "place" ? (
          <FoundReview
            reviewing={reviewing}
            item={step.item}
            onBack={back}
            onClose={onClose}
            onSaved={(result) => saved(step.item.type, result)}
            onByHand={() => {
              if (step.item.type !== "place") {
                setStep({ at: "by-hand", type: step.item.type, name: step.item.title });
              }
            }}
          />
        ) : step.at === "place" ? (
          <PlaceForm
            start={step.start}
            startErrors={step.errors}
            startTake={step.take}
            reviewing={reviewing}
            found={step.item && { osm: step.item.found.osm, website: step.item.found.website }}
            onBack={() => (step.item ? setStep({ at: "review", item: step.item }) : back())}
            onClose={onClose}
            onSaved={(result) => saved("place", result)}
          />
        ) : step.at === "by-hand" ? (
          <ByHandForm
            type={step.type}
            name={step.name}
            onBack={back}
            onClose={onClose}
            onLink={() => setStep({ at: "link" })}
            onCreated={(id, title) => {
              toast({ tone: "success", title: `Added “${short(title)}”` });
              leave(`${itemHref(step.type, id)}?edit=1` as Route);
            }}
          />
        ) : step.at === "link" ? (
          <LinkForm
            key={step.url}
            start={step.url}
            name={step.name}
            onBack={back}
            onClose={onClose}
            onSaved={(result) => saved(result.type, result)}
            onView={leave}
          />
        ) : step.at === "note" || step.at === "quote" ? (
          <TextForm
            key={step.at}
            mode={step.at}
            start={step.text}
            onBack={back}
            onClose={onClose}
            onSaved={(result) => saved(step.at as "note" | "quote", result)}
          />
        ) : step.at === "image" || step.at === "pdf" ? (
          <FileForm
            key={step.at}
            kind={step.at}
            start={step.file}
            onBack={back}
            onClose={onClose}
            onSaved={(result) => saved(result.type, result)}
          />
        ) : null}
      </div>
    </DialogSurface>
  );
}

interface Saved extends Partial<ShareResult> {
  id: string;
  title: string;
  /** It was there already, and not added again. */
  existing?: boolean;
  /** What was said about it was added to the one that's there. */
  updated?: boolean;
  /** Its photo is still being read, and is added to it after this. */
  photoLater?: boolean;
}

/** By then a photo that came too late for the save itself is there to be shown. */
const PHOTO_LATER_MS = 5000;

const short = (title: string) => (title.length > 60 ? `${title.slice(0, 58).trimEnd()}…` : title);
