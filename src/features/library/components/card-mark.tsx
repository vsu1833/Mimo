import {
  AtSign,
  Camera,
  FileUp,
  GitBranch,
  Link2,
  MessageCircle,
  MessagesSquare,
  Music2,
  Pin,
  SquarePlay,
  type LucideIcon,
} from "lucide-react";
import { isLibraryType, itemTypeMeta } from "@/features/library/item-types";
import {
  sourcePlatformLabels,
  sourcePlatformOf,
  type SourcePlatformId,
} from "@/features/library/platforms";
import { itemHost, type LibraryItem } from "@/features/library/types";

/** What each source is about, not its logo. */
const SOURCE_ICONS: Partial<Record<SourcePlatformId, LucideIcon>> = {
  youtube: SquarePlay,
  vimeo: SquarePlay,
  tiktok: Music2,
  instagram: Camera,
  pinterest: Pin,
  x: AtSign,
  threads: AtSign,
  facebook: MessagesSquare,
  reddit: MessageCircle,
  github: GitBranch,
  web: Link2,
  upload: FileUp,
};

/**
 * The small mark at the corner of a card: what kind of thing it is, or for
 * something saved from the internet, where it's from.
 */
export function cardMark(item: LibraryItem): { icon: LucideIcon; label: string } {
  const kind = itemTypeMeta[item.type];
  if (isLibraryType(item.type)) return kind;
  const source = sourcePlatformOf(item);
  const icon = SOURCE_ICONS[source];
  if (!icon) return kind;
  return {
    icon,
    label: source === "web" ? (itemHost(item) ?? kind.label) : sourcePlatformLabels[source],
  };
}

export function CardMark({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <span title={label} className="flex shrink-0 text-ink-subtle">
      <Icon className="size-3.5" strokeWidth={1.75} aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  );
}
