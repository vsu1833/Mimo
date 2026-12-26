"use client";

import { Ban, Ellipsis, Flag } from "lucide-react";
import type { Route } from "next";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { IconButton, type ButtonSize, type ButtonVariant } from "@/components/ui/button";
import { DropdownMenu } from "@/components/ui/menu";
import { signInHref } from "@/features/auth/use-sign-in-href";
import { targetNames, type ReportTarget } from "../types";
import { BlockDialog } from "./block-dialog";
import { ReportDialog } from "./report-dialog";

/**
 * "More" menu on other people's profiles and content: report it, or block the
 * person. Signed-out visitors are taken to sign in and brought back.
 */
export function SafetyMenu({
  target,
  person,
  signedIn,
  afterBlock = "stay",
  variant = "ghost",
  size = "md",
  side,
  className,
}: {
  target: ReportTarget;
  /** Whose it is. */
  person: { username: string };
  signedIn: boolean;
  /** Content disappears once its author is blocked, so those pages go to the profile. */
  afterBlock?: "stay" | "profile";
  variant?: ButtonVariant;
  size?: ButtonSize;
  side?: "top" | "bottom";
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [dialog, setDialog] = useState<"report" | "block" | null>(null);
  const label = `More about ${target.name}`;
  const open = (next: "report" | "block") => {
    if (signedIn) setDialog(next);
    else router.push(signInHref(pathname, window.location.search));
  };

  return (
    <>
      <DropdownMenu
        label={label}
        side={side}
        className={className}
        renderTrigger={(props) => (
          <IconButton {...props} label={label} variant={variant} size={size}>
            <Ellipsis aria-hidden />
          </IconButton>
        )}
        items={[
          {
            label: `Report ${targetNames[target.type]}`,
            icon: Flag,
            onSelect: () => open("report"),
          },
          {
            label: `Block @${person.username}`,
            icon: Ban,
            tone: "danger",
            onSelect: () => open("block"),
          },
        ]}
      />
      <ReportDialog target={target} open={dialog === "report"} onClose={() => setDialog(null)} />
      <BlockDialog
        person={person}
        open={dialog === "block"}
        onClose={() => setDialog(null)}
        onBlocked={() => {
          if (afterBlock === "profile") router.replace(`/u/${person.username}` as Route);
        }}
      />
    </>
  );
}
