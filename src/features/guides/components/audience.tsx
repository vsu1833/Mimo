"use client";

import dynamic from "next/dynamic";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { NotShown } from "../types";

// Most visits never open either.
const ChooseShown = dynamic(() => import("./choose-shown").then((m) => m.ChooseShown), {
  ssr: false,
});
const AskToShow = dynamic(() => import("./ask-to-show").then((m) => m.AskToShow), { ssr: false });

type Question =
  | { kind: "choose"; collection: NotShown["collection"]; justOpened: boolean }
  | { kind: "ask"; about: NotShown[] };

interface Audience {
  /**
   * Opens the list of everything in a public collection, to tick what others
   * see of it. `justOpened`: it was made public a moment ago.
   */
  choose: (collection: NotShown["collection"], justOpened?: boolean) => void;
  /** Asks about private things that were just put in public collections. */
  ask: (about: (NotShown | undefined)[]) => void;
}

const AudienceContext = createContext<Audience | null>(null);

/**
 * What others see in someone's collections is only ever decided by the person
 * themself. Any component can put the question to them through this; the
 * windows wait for each other, and stay when the page behind them changes.
 */
export function useAudience() {
  const audience = useContext(AudienceContext);
  if (!audience) throw new Error("useAudience must be used inside <AudienceProvider>");
  return audience;
}

/** One question for one thing, in however many collections; otherwise one for each collection. */
export function toQuestions(about: (NotShown | undefined)[]): NotShown[][] {
  const open = about.flatMap((part) => (part?.things.length ? part : []));
  const only = open[0]?.things[0].itemId;
  return open.every(({ things }) => things.length === 1 && things[0].itemId === only)
    ? open.length
      ? [open]
      : []
    : open.map((part) => [part]);
}

export function AudienceProvider({ children }: { children: ReactNode }) {
  const [questions, setQuestions] = useState<(Question & { id: number })[]>([]);
  const nextId = useRef(0);

  const add = useCallback((question: Question) => {
    const id = nextId.current++;
    setQuestions((current) => [...current, { ...question, id }]);
  }, []);
  const audience = useMemo<Audience>(
    () => ({
      choose: (collection, justOpened = false) => add({ kind: "choose", collection, justOpened }),
      ask: (about) => toQuestions(about).forEach((part) => add({ kind: "ask", about: part })),
    }),
    [add],
  );

  const now = questions[0];
  const close = () => setQuestions((current) => current.filter(({ id }) => id !== now?.id));

  return (
    <AudienceContext value={audience}>
      {children}
      {now?.kind === "choose" ? (
        <ChooseShown
          key={now.id}
          collection={now.collection}
          justOpened={now.justOpened}
          onClose={close}
        />
      ) : now ? (
        <AskToShow key={now.id} about={now.about} onClose={close} />
      ) : null}
    </AudienceContext>
  );
}

/**
 * For a window in which things are ticked and unticked: remembers what others
 * don't see yet, and asks about it once that window is closed.
 */
export function useAskLater() {
  const { ask } = useAudience();
  const waiting = useRef(new Map<string, NotShown>());
  const closed = useRef(false);

  const say = () => {
    const about = [...waiting.current.values()];
    waiting.current.clear();
    ask(about);
  };

  return {
    /** After each tick, with what the server said about it. */
    note(collectionId: string, itemId: string, about: NotShown | undefined) {
      const known = waiting.current.get(collectionId);
      const things = (known?.things ?? []).filter((thing) => thing.itemId !== itemId);
      const part = about ?? known;
      if (part) {
        waiting.current.set(collectionId, {
          collection: part.collection,
          things: [...things, ...(about?.things ?? [])],
        });
      }
      // The answer can take longer than somebody needs to close the window.
      if (closed.current) say();
    },
    closing() {
      closed.current = true;
      say();
    },
  };
}
