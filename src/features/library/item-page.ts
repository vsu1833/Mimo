import "server-only";
import { notFound, redirect } from "next/navigation";
import { keepForViewer } from "@/lib/server/viewer-cache";
import { getItem, getItemContent, NO_CONTENT } from "./data";
import { itemHref } from "./item-href";
import type { ItemType } from "./item-types";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The save a page is about, or null: someone else's looks exactly like a missing one. */
export async function readItem(id: string) {
  return ID.test(id) ? readOwn(id.toLowerCase()) : null;
}

/**
 * The same for the page of one kind of thing. What became another kind, like a
 * film that's really a series, has its page elsewhere now.
 */
export async function readItemOf(type: ItemType, id: string) {
  const item = await readItem(id);
  if (!item) notFound();
  if (item.type !== type) redirect(itemHref(item.type, item.id));
  return item;
}

async function readOwn(id: string) {
  "use cache: private";
  keepForViewer();
  return getItem(id);
}

/** The notes about it, and what text there is of it. */
export async function readContent(id: string) {
  return ID.test(id) ? readOwnContent(id.toLowerCase()) : NO_CONTENT;
}

async function readOwnContent(id: string) {
  "use cache: private";
  keepForViewer();
  return getItemContent(id);
}
