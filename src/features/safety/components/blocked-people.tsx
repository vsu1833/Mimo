"use client";

import { Ban } from "lucide-react";
import { useState, useTransition } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Day } from "@/components/ui/day";
import type { BlockedPerson } from "../types";
import { useSetBlocked } from "./block-dialog";

export function UnblockButton({
  person,
  variant = "secondary",
}: {
  person: BlockedPerson;
  variant?: "primary" | "secondary";
}) {
  const setBlockedState = useSetBlocked();
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <>
      <Button
        variant={variant}
        size="sm"
        disabled={pending}
        aria-label={`Unblock ${person.displayName}`}
        onClick={() => setConfirming(true)}
      >
        {pending ? "Unblocking…" : "Unblock"}
      </Button>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() =>
          startTransition(async () => {
            await setBlockedState(person, false);
          })
        }
        title={`Unblock @${person.username}?`}
        description="You'll be able to see each other and interact again. Earlier follows don't come back by themselves."
        confirmLabel="Unblock"
      />
    </>
  );
}

/** The blocked list in Settings. */
export function BlockedPeople({ people }: { people: BlockedPerson[] }) {
  if (!people.length) {
    return <p className="text-sm text-ink-muted">You haven&rsquo;t blocked anyone.</p>;
  }
  return (
    <ul className="-my-2 divide-y divide-line">
      {people.map((person) => (
        <li key={person.username} className="flex items-center gap-3 py-2.5">
          <Avatar name={person.displayName} src={person.avatarUrl} size="md" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-ink">{person.displayName}</p>
            <p className="truncate text-[0.8125rem] text-ink-muted">
              @{person.username} · Blocked <Day at={person.blockedAt} />
            </p>
          </div>
          <UnblockButton person={person} />
        </li>
      ))}
    </ul>
  );
}

/** In place of the profile of someone the viewer has blocked. */
export function BlockedProfile({ person }: { person: BlockedPerson }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
      <Ban className="size-6 text-ink-subtle" strokeWidth={1.75} aria-hidden />
      <h1 className="mt-4 text-display-sm break-words">You blocked @{person.username}</h1>
      <p className="mt-2 mb-6 text-sm leading-relaxed text-ink-muted">
        You don&rsquo;t see each other&rsquo;s profiles or anything either of you shares.
      </p>
      <UnblockButton person={person} variant="primary" />
    </div>
  );
}
