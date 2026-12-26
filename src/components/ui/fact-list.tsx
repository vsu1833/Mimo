import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** What's known about something, a name and a value to a line. */
export function FactList({
  facts,
  className,
}: {
  facts: { name: string; value: ReactNode }[];
  className?: string;
}) {
  return (
    <dl className={cn("divide-y divide-line text-sm", className)}>
      {facts.map(({ name, value }) => (
        <div key={name} className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3 py-2.5">
          <dt className="text-ink-muted">{name}</dt>
          <dd className="break-words whitespace-pre-line text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
