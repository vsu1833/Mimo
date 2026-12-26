import { Globe, Lock, type LucideIcon } from "lucide-react";
import type { Visibility } from "@/features/library/visibility";
import { cn } from "@/lib/utils";

/** What each setting is called, and what it means in a few words. */
export const visibilityWords: Record<
  Visibility,
  { label: string; icon: LucideIcon; who: string; says: string }
> = {
  public: {
    label: "Public",
    icon: Globe,
    who: "Everyone",
    says: "Anyone can open it, and it's on your profile. Private things you put in it stay private until you say otherwise.",
  },
  private: {
    label: "Private",
    icon: Lock,
    who: "Only you",
    says: "Only you can see it. You can make it public at any time, with everything in it.",
  },
};

/** Who can see a collection: a sign and a word, or only the sign where there's little room. */
export function VisibilityMark({
  visibility,
  short = false,
}: {
  visibility: Visibility;
  short?: boolean;
}) {
  const { label, icon: Icon, who } = visibilityWords[visibility];
  return (
    <span
      title={`${label}: ${who.toLowerCase()} can see it`}
      className="inline-flex shrink-0 items-center gap-1"
    >
      <Icon className={cn("size-3.5", visibility === "public" && "text-sage")} aria-hidden />
      <span className={short ? "sr-only" : undefined}>{label}</span>
    </span>
  );
}
