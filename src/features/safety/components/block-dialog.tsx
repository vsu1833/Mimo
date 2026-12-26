"use client";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { clearFollows } from "@/features/social/follow-store";
import { unreachable } from "@/lib/call-action";
import { setBlocked } from "../actions";

/** Blocks or unblocks someone, with a message either way. */
export function useSetBlocked() {
  const toast = useToast();
  return async (person: { username: string }, blocked: boolean) => {
    const result = await setBlocked(person.username, blocked).catch(unreachable);
    if (!result.ok) {
      toast({ title: "That didn't work", description: result.error, tone: "error" });
      return false;
    }
    // Blocking ends follows, so Follow buttons start from the server again.
    clearFollows();
    toast({
      title: blocked ? `Blocked @${person.username}` : `Unblocked @${person.username}`,
      description: blocked ? "You can undo this in Settings." : undefined,
      tone: "success",
    });
    return true;
  };
}

/** Asks before blocking, and says plainly what it does. */
export function BlockDialog({
  person,
  open,
  onClose,
  onBlocked,
}: {
  person: { username: string };
  open: boolean;
  onClose: () => void;
  onBlocked?: () => void;
}) {
  const setBlockedState = useSetBlocked();
  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      onConfirm={() => {
        void setBlockedState(person, true).then((done) => {
          if (done) onBlocked?.();
        });
      }}
      title={`Block @${person.username}?`}
      description={
        <ul className="grid list-disc gap-1.5 pl-4">
          <li>You won&rsquo;t see each other&rsquo;s profiles or anything either of you shares.</li>
          <li>They can&rsquo;t follow you, or like or comment on what you share.</li>
          <li>Any follows between you end, and their comments on your posts are hidden.</li>
          <li>They aren&rsquo;t told. Signed out, they could still see what you share publicly.</li>
        </ul>
      }
      confirmLabel="Block"
      tone="danger"
    />
  );
}
