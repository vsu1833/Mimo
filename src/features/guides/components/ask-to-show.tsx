"use client";

import { Folder } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { useToast } from "@/components/ui/toast";
import { callSave } from "@/lib/call-action";
import { pluralize } from "@/lib/format";
import { allButOwn } from "../share";
import { answerShown } from "../share-actions";
import type { NotShown, OwnWork } from "../types";
import { Choice, ChooseAll, ThingChoice, toggled } from "./choice";
import { getReady } from "./get-ready";

/** What others would see of one thing. */
const WOULD_SEE: Record<OwnWork | "found", string> = {
  found:
    "Others would see its title, picture, link and a short description there. Your rating, review and notes stay private.",
  note: "It's your own note, so others would read all of it there.",
  file: "It's your own file, so others would see its name and picture there.",
};

/**
 * Right after something private was put in a collection others can open:
 * whether they may see it there. Closing the window leaves it private.
 */
export function AskToShow({ about, onClose }: { about: NotShown[]; onClose: () => void }) {
  const toast = useToast();
  const [{ collection, things }] = about;
  const [thing] = things;
  const one = things.length === 1;
  /** One thing in several collections: those are what's ticked then. */
  const places = about.length > 1 ? about.map((part) => part.collection) : null;
  const list = places ?? (one ? null : things);

  const [ticked, setTicked] = useState(
    () => new Set(places && !thing.own ? places.map(({ id }) => id) : allButOwn(things)),
  );
  const [error, setError] = useState<string | null>(null);
  /** What it's busy with, as the button says it. */
  const [busy, setBusy] = useState<string | null>(null);
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);

  /** What was said about each collection. */
  const answers = (show: boolean) =>
    about.map(({ collection: { id }, things: added }) => {
      const wanted = added
        .map(({ itemId }) => itemId)
        .filter((itemId) => show && (!list || ticked.has(places ? id : itemId)));
      return {
        id,
        show: wanted,
        keep: added.flatMap(({ itemId }) => (wanted.includes(itemId) ? [] : itemId)),
      };
    });

  function keep() {
    onClose();
    // They're private either way; this only remembers that it was asked.
    for (const answer of answers(false)) {
      void callSave(() => answerShown(answer.id, [], answer.keep));
    }
  }

  async function show() {
    setError(null);
    setBusy(one ? "Showing it…" : "Showing them…");
    const chosen = answers(true);
    const ready = await getReady(
      [...new Set(chosen.flatMap((answer) => answer.show))],
      setBusy,
      () => closed.current,
    );
    let problem = ready.ok ? null : ready.error;
    if (ready.ok) {
      for (const answer of chosen) {
        const result = await callSave(() => answerShown(answer.id, answer.show, answer.keep));
        if (!result.ok) problem = result.error;
      }
    }
    if (closed.current) return;
    setBusy(null);
    if (problem) {
      setError(problem);
      return;
    }
    onClose();
    toast({
      title: one ? "Others see it now" : `Others see ${ticked.size} more things now`,
      description: places
        ? `In ${pluralize(ticked.size, "collection")}.`
        : `In ${collection.name}.`,
      tone: "success",
    });
  }

  const name = `“${thing.title}”`;
  return (
    <Dialog
      open
      onClose={onClose}
      size={list ? "md" : "sm"}
      title={
        places
          ? `Show ${name} in these collections?`
          : `Show ${one ? name : "these"} in ${collection.name}?`
      }
      description={
        one ? (
          <>
            {places ? "They're" : "The collection is"} public, and this is private.{" "}
            {WOULD_SEE[thing.own ?? "found"]}
          </>
        ) : (
          <>
            The collection is public, and what you added is private. Others would see the title,
            picture, link and a short description of what you tick. Your ratings, reviews and notes
            stay private.
          </>
        )
      }
      footer={
        <>
          <Button variant="secondary" disabled={Boolean(busy)} onClick={keep}>
            {one ? "Keep it private" : "Keep them private"}
          </Button>
          <Button
            disabled={Boolean(busy) || (list !== null && !ticked.size)}
            onClick={() => void show()}
          >
            {busy ?? (one ? "Show it" : `Show ${pluralize(ticked.size, "thing")}`)}
          </Button>
        </>
      }
    >
      {list || error ? (
        <fieldset disabled={Boolean(busy)} className="grid min-w-0 gap-2">
          {error ? <Notice tone="error">{error}</Notice> : null}
          {places || !list ? null : (
            <div className="flex justify-end empty:hidden">
              <ChooseAll ids={allButOwn(things)} ticked={ticked} onChange={setTicked} />
            </div>
          )}
          {list ? (
            <ul className="-mx-2 grid grid-cols-1 gap-0.5">
              {places
                ? places.map(({ id, name: place }) => (
                    <Choice
                      key={id}
                      thumb={<Folder className="size-4.5 shrink-0 text-ink-subtle" aria-hidden />}
                      title={place}
                      detail="Public"
                      checked={ticked.has(id)}
                      onChange={(on) => setTicked((now) => toggled(now, id, on))}
                    />
                  ))
                : things.map((entry) => (
                    <ThingChoice
                      key={entry.itemId}
                      thing={entry}
                      checked={ticked.has(entry.itemId)}
                      onChange={(on) => setTicked((now) => toggled(now, entry.itemId, on))}
                    />
                  ))}
            </ul>
          ) : null}
        </fieldset>
      ) : null}
    </Dialog>
  );
}
