import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { pluralize } from "@/lib/format";
import { readOwnRestrictions } from "../reads";
import { targetNames, type TargetType } from "../types";

/** Above a list of someone's own things, or one of them, when moderators have limited any. */
export async function RestrictionNotice({
  type,
  id,
}: {
  type: Exclude<TargetType, "profile">;
  /** Only this one. */
  id?: string;
}) {
  const restrictions = await readOwnRestrictions();
  const account = restrictions.some((restriction) => restriction.type === "profile");
  const items = restrictions.filter(
    (restriction) => restriction.type === type && (!id || restriction.id === id),
  );
  if (!account && !items.length) return null;
  return (
    <div className="mt-6 flex items-start gap-3 rounded-card border border-line bg-surface px-4 py-3 text-sm">
      <ShieldAlert className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
      <p className="min-w-0 leading-relaxed break-words text-ink-muted">
        {account
          ? "Your account can't publish right now."
          : items.length === 1
            ? `Moderators have hidden “${items[0].label}”.`
            : `Moderators have hidden ${pluralize(items.length, targetNames[type])}.`}{" "}
        <Link
          href="/settings#restrictions"
          className="font-medium text-ink underline-offset-4 hover:underline"
        >
          See why
        </Link>
      </p>
    </div>
  );
}
