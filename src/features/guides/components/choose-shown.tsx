"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { DialogPanel, DialogSurface } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { itemTypeMeta } from "@/features/library/item-types";
import { callAction, callSave } from "@/lib/call-action";
import { pluralize } from "@/lib/format";
import { GUIDE_ENTRIES_MAX } from "../schema";
import { allButOwn, startingChoice } from "../share";
import { chooseShown, loadCollectionShare } from "../share-actions";
import { guidePath, type CollectionShare, type NotShown } from "../types";
import { Choice, ChoiceThumb, ChooseAll, ThingChoice, toggled } from "./choice";
import { getReady } from "./get-ready";

const THEY_SEE =
  "Others see the title, picture, link and a short description of what you tick. Your ratings, reviews and notes stay private, except in what you've posted in Community.";

/**
 * Everything in a public collection, ticked where others see it. Nothing
 * private is ticked until its owner does that.
 */
export function ChooseShown({
  collection,
  justOpened,
  onClose,
}: {
  collection: NotShown["collection"];
  /** It was made public a moment ago. */
  justOpened: boolean;
  onClose: () => void;
}) {
  const [loaded, setLoaded] = useState<
    { ok: true; share: CollectionShare } | { ok: false; error: string } | null
  >(null);

  useEffect(() => {
    let wanted = true;
    void callAction(() => loadCollectionShare(collection.id)).then((result) => {
      if (wanted) setLoaded(result);
    });
    return () => {
      wanted = false;
    };
  }, [collection.id]);

  const words = {
    title: justOpened ? `${collection.name} is public now` : "What others see",
    description: justOpened
      ? `It's on your profile, and anyone can open it. What's private in it stays private until you tick it here. ${THEY_SEE}`
      : THEY_SEE,
  };

  return (
    <DialogSurface open onClose={onClose} size="lg" described>
      {!loaded ? (
        <DialogPanel {...words}>
          <div role="status" aria-label="Looking through the collection" className="grid gap-3">
            {[0, 1, 2, 3].map((row) => (
              <Skeleton key={row} className="h-12 w-full" />
            ))}
          </div>
        </DialogPanel>
      ) : loaded.ok && (loaded.share.things.length || loaded.share.others.length) ? (
        <ShownForm share={loaded.share} words={words} justOpened={justOpened} onClose={onClose} />
      ) : (
        <DialogPanel
          {...words}
          footer={
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
          }
        >
          {loaded.ok ? (
            <p className="py-4 text-sm text-ink-muted">There&apos;s nothing in it yet.</p>
          ) : (
            <Notice tone="error">{loaded.error}</Notice>
          )}
        </DialogPanel>
      )}
    </DialogSurface>
  );
}

function ShownForm({
  share,
  words,
  justOpened,
  onClose,
}: {
  share: CollectionShare;
  words: { title: string; description: string };
  justOpened: boolean;
  onClose: () => void;
}) {
  const { things, others } = share;
  const toast = useToast();
  const router = useRouter();
  const [ticked, setTicked] = useState(() => new Set(startingChoice(share)));
  const [kept, setKept] = useState(() => new Set(others.map((entry) => entry.entryId)));
  const [error, setError] = useState<string | null>(null);
  /** What it's busy with, as the button says it. */
  const [busy, setBusy] = useState<string | null>(null);
  /** Closing the window stops it, as long as nothing has changed yet. */
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);

  async function save() {
    setError(null);
    setBusy("Saving…");
    const chosen = things.filter((thing) => ticked.has(thing.itemId));
    // Posts have what they need, and so has what others see already.
    const ready = await getReady(
      chosen.flatMap((thing) => (thing.posted || thing.shared ? [] : thing.itemId)),
      setBusy,
      () => closed.current,
    );
    if (!ready.ok) {
      if (ready.error) {
        setBusy(null);
        setError(ready.error);
      } else {
        toast({
          title: "Nothing was changed",
          description: "The window was closed before everything was ready.",
        });
      }
      return;
    }
    const result = await callSave(() =>
      chooseShown({
        collectionId: share.id,
        revision: share.revision,
        itemIds: chosen.map((thing) => thing.itemId),
        entryIds: [...kept, ...share.hidden],
      }),
    );
    if (!closed.current) {
      setBusy(null);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onClose();
    }
    toast(
      result.ok
        ? {
            title: result.seen
              ? `Others see ${pluralize(result.seen, "thing")} in ${share.name}`
              : `Others see nothing in ${share.name} for now`,
            tone: "success",
            action: {
              label: "View",
              onClick: () => router.push(guidePath(share.slug) as Route),
            },
          }
        : { title: "What others see wasn't changed", description: result.error, tone: "error" },
    );
  }

  return (
    <DialogPanel
      {...words}
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        if (!busy) void save();
      }}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {justOpened ? "Not now" : "Cancel"}
          </Button>
          <Button type="submit" disabled={Boolean(busy)}>
            {busy ?? "Save"}
          </Button>
        </>
      }
    >
      <fieldset disabled={Boolean(busy)} className="grid min-w-0 gap-5">
        {error ? <Notice tone="error">{error}</Notice> : null}
        {things.length ? (
          <section aria-labelledby="shown-things">
            <div className="flex items-baseline justify-between gap-3 border-t border-line pt-4">
              <h3 id="shown-things" className="text-sm font-medium text-ink">
                Others see{" "}
                <span className="font-normal text-ink-muted" aria-live="polite">
                  {ticked.size} of {things.length}
                </span>
              </h3>
              <ChooseAll ids={allButOwn(things)} ticked={ticked} onChange={setTicked} />
            </div>
            <ul className="-mx-2 mt-1.5 grid grid-cols-1 gap-0.5">
              {things.map((thing) => (
                <ThingChoice
                  key={thing.itemId}
                  thing={thing}
                  checked={ticked.has(thing.itemId)}
                  onChange={(on) => setTicked((now) => toggled(now, thing.itemId, on))}
                />
              ))}
            </ul>
            {share.more ? (
              <p className="mt-2 text-[0.8125rem] text-ink-muted">
                These are the first {GUIDE_ENTRIES_MAX}, which is as much as others can see in one
                collection.
              </p>
            ) : null}
          </section>
        ) : null}

        {others.length ? (
          <section aria-labelledby="shown-others">
            <h3
              id="shown-others"
              className="border-t border-line pt-4 text-sm font-medium text-ink"
            >
              Also in it
            </h3>
            <p className="mt-0.5 text-[0.8125rem] text-ink-muted">
              {share.kind === "smart"
                ? "Posts from Community, and what its conditions don't find anymore."
                : "Posts from Community that you added."}
            </p>
            <ul className="-mx-2 mt-1.5 grid grid-cols-1 gap-0.5">
              {others.map((entry) => (
                <Choice
                  key={entry.entryId}
                  thumb={<ChoiceThumb type={entry.type} src={entry.image} />}
                  title={entry.title}
                  detail={entry.by ? `Shared by ${entry.by}` : itemTypeMeta[entry.type].label}
                  checked={kept.has(entry.entryId)}
                  onChange={(on) => setKept((now) => toggled(now, entry.entryId, on))}
                />
              ))}
            </ul>
          </section>
        ) : null}
      </fieldset>
    </DialogPanel>
  );
}
