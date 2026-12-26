import { aiSetup } from "@/features/enrichment/ai/provider";
import { readContent } from "@/features/library/item-page";
import type { LibraryItem } from "@/features/library/types";
import { notesState } from "../notes-state";
import { AiNotesSection } from "./ai-notes";

/**
 * What AI made of the page a recipe, film or place was saved from, on its page
 * on the shelf, as a part of its panel. Only there when there is some: these
 * pages are about the thing itself.
 */
export async function LinkNotes({ item }: { item: LibraryItem }) {
  if (!item.canonicalUrl && !item.originalUrl) return null;
  const { notes } = await readContent(item.id);
  const { on, seesOwn } = aiSetup();
  const ai = { on, seesOwn };
  if (notesState(item, notes.ai, ai) !== "made") return null;
  return (
    <div className="py-7">
      <AiNotesSection item={item} notes={notes.ai} ai={ai} />
    </div>
  );
}
