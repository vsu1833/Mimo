import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { readLink } from "@/features/enrichment/read-link";
import { canonicalizeUrl, describeLink, parseLink, URL_MAX } from "@/features/library/links";
import { getSessionUser } from "@/features/profile/data";
import { logger } from "@/lib/logger";
import type { LinkPreview } from "@/features/save/types";

const input = z.object({ url: z.string().max(URL_MAX + 100) });

/** What a link's page says about itself, to look at before saving it. */
export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!(await getSessionUser())) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401, headers });
  }
  const parsed = input.safeParse(await request.json().catch(() => null));
  const link = parsed.success ? parseLink(parsed.data.url) : null;
  if (!link?.ok) {
    return NextResponse.json({ error: "Paste a link." }, { status: 400, headers });
  }
  const canonical = canonicalizeUrl(link.url);
  try {
    const read = await readLink(canonical);
    const preview: LinkPreview = {
      title: read.title,
      description: read.description,
      imageUrl: read.imageUrl,
      type: read.typeHint,
      source: read.siteName ?? describeLink(canonical).source,
    };
    return NextResponse.json({ preview }, { headers });
  } catch (error) {
    logger.warn("Link preview failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "No preview." }, { status: 502, headers });
  }
}
