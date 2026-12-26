import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { OnStage } from "./on-stage";

/** Words that are looked at like a picture: a quote, a note. Long ones scroll by themselves. */
export function WordsOnStage({ children }: { children: ReactNode }) {
  return (
    <div className="flex w-full scrollbar-thin flex-col lg:max-h-full lg:overflow-y-auto">
      <div className="m-auto w-full max-w-2xl py-6 lg:px-4">{children}</div>
    </div>
  );
}

/** How the words of a quote are set, by how many there are. */
export const quoteClasses = (text: string) =>
  cn(
    "font-serif font-normal tracking-normal text-pretty break-words text-ink",
    text.length > 260
      ? "text-[1.375rem] leading-[1.35] sm:text-2xl"
      : "text-[1.75rem] leading-[1.25] sm:text-[2.125rem] sm:leading-[1.2]",
  );

/** What stands in for a picture there isn't: what it's called, on a sheet of paper. */
export function TitleOnStage({
  icon: Icon,
  title,
  from,
}: {
  icon: LucideIcon;
  title: string;
  /** Where it's from. */
  from?: string | null;
}) {
  return (
    <OnStage ratio={4 / 3} widest="34rem" className="border border-line bg-surface">
      <div aria-hidden className="flex size-full flex-col justify-between gap-4 p-5 sm:p-7">
        <Icon className="size-6 shrink-0 text-ink-subtle" strokeWidth={1.5} />
        <span className="grid min-w-0 gap-2">
          <span className="line-clamp-5 font-serif text-xl leading-tight text-balance break-words text-ink sm:text-[1.75rem]">
            {title}
          </span>
          {from ? <span className="truncate text-sm text-ink-muted">{from}</span> : null}
        </span>
      </div>
    </OnStage>
  );
}
