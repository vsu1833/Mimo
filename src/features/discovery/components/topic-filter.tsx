"use client";

import { ChevronDown } from "lucide-react";
import type { Route } from "next";
import { Button } from "@/components/ui/button";
import { ChipCount, ChipLink } from "@/components/ui/chip";
import { Popover } from "@/components/ui/popover";
import { formatCount } from "@/lib/format";

/** One thing to narrow a list to, as a link that adds or removes it. */
export interface FilterChoice {
  key: string;
  label: string;
  href: string;
  active: boolean;
  /** How many there are; left out where that would count something else. */
  total: number | null;
}

function Choices({ title, choices }: { title: string; choices: FilterChoice[] }) {
  if (!choices.length) return null;
  return (
    <div role="group" aria-label={title}>
      <p className="mb-2 text-xs text-ink-subtle">{title}</p>
      <div className="flex flex-wrap gap-1.5">
        {choices.map((choice) => (
          <ChipLink
            key={choice.key}
            href={choice.href as Route}
            active={choice.active}
            scroll={false}
            className="max-w-full"
          >
            <span className="truncate">{choice.label}</span>
            {choice.total ? <ChipCount>{formatCount(choice.total)}</ChipCount> : null}
          </ChipLink>
        ))}
      </div>
    </div>
  );
}

/** "Topics", with what people have shared things about. */
export function TopicFilter({
  topics,
  interests,
}: {
  topics: FilterChoice[];
  interests: FilterChoice[];
}) {
  if (!topics.length && !interests.length) return null;
  const chosen = [...topics, ...interests].filter((choice) => choice.active).length;
  return (
    <Popover
      label="Topics and interests"
      className="w-[min(28rem,calc(100vw-2rem))]"
      renderTrigger={(props) => (
        <Button {...props} variant="ghost" size="sm" className="px-2.5">
          Topics
          {chosen ? (
            <span className="flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-ink px-1 text-[0.6875rem] text-canvas tabular-nums">
              {chosen}
              <span className="sr-only"> chosen</span>
            </span>
          ) : null}
          <ChevronDown aria-hidden />
        </Button>
      )}
    >
      {() => (
        <div className="grid max-h-[min(24rem,60dvh)] gap-4 overflow-y-auto overscroll-contain p-4">
          <Choices title="Topics" choices={topics} />
          <Choices title="Interests" choices={interests} />
        </div>
      )}
    </Popover>
  );
}
