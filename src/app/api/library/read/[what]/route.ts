import { NextResponse, type NextRequest } from "next/server";
import {
  getItemText,
  getFilterChoices,
  listCollectionChoices,
  listTags,
} from "@/features/library/data";
import { getSessionUser } from "@/features/profile/data";
import { logger } from "@/lib/logger";

/** What a menu or dialog asks for when it's opened. */
const readers: Record<string, (params: URLSearchParams) => Promise<unknown>> = {
  tags: () => listTags(),
  /** The collections a save can be put in, and which it's in (`item`). */
  collections: (params) => listCollectionChoices(params.get("item")),
  /** Everything a list (`section`) can be narrowed to. */
  filters: (params) => getFilterChoices(params.get("section") ?? ""),
  /** The readable text found in a save (`item`): an article, a document. */
  text: (params) => getItemText(params.get("item") ?? ""),
};

/** Parts of the signed-in person's own library. */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/api/library/read/[what]">,
) {
  const headers = { "Cache-Control": "private, no-store" };
  const { what } = await params;
  const read = Object.hasOwn(readers, what) ? readers[what] : null;
  if (!read) return NextResponse.json({ error: "Not found." }, { status: 404, headers });
  if (!(await getSessionUser())) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401, headers });
  }
  try {
    return NextResponse.json(await read(request.nextUrl.searchParams), { headers });
  } catch (error) {
    logger.error("Library: reading failed", {
      what,
      message: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Couldn't load that." }, { status: 500, headers });
  }
}
