/** Private bucket for files saved to the library (see the Stage 4 migration). */
export const ITEM_ASSETS_BUCKET = "item-assets";

/**
 * Bucket that held the uploaded covers of public collections before a
 * collection was one thing (see the Stage 13 migration). Covers in it are still
 * used; new ones go with their owner's other files.
 */
export const GUIDE_COVERS_BUCKET = "guide-covers";

/** Folder in someone's storage for the uploaded covers of a collection. */
export function collectionCoverFolder(userId: string, collectionId: string) {
  return `${userId}/collections/${collectionId}`;
}

/** Which bucket an uploaded collection cover is in: its path tells. */
export function collectionCoverBucket(path: string) {
  return path.split("/")[1] === "collections" ? ITEM_ASSETS_BUCKET : GUIDE_COVERS_BUCKET;
}

/** Storage paths for one upload: `<user id>/<upload id>/original.<ext>` and `thumb.<ext>`. */
export function uploadPaths(
  userId: string,
  uploadId: string,
  originalExt: string,
  thumbExt?: string,
) {
  const folder = `${userId}/${uploadId}`;
  return {
    folder,
    original: `${folder}/original.${originalExt}`,
    thumbnail: thumbExt ? `${folder}/thumb.${thumbExt}` : null,
  };
}
