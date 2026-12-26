import "server-only";
import { readLink } from "@/features/enrichment/read-link";
import { htmlToText } from "@/features/enrichment/html";
import { DETAIL_TEXT_MAX } from "@/features/library/details";
import { websiteHref } from "../location";
import { getJson, HOUR, remember } from "@/lib/server/open-data";
import { askNominatim } from "./nominatim";
import { firstPhone } from "./query";
import type { PlaceExtras, PlacePhoto } from "./types";

/**
 * More about one result, once it's chosen: opening hours and contact details
 * from OpenStreetMap, and a photo from Wikimedia Commons or the place's own
 * website. A place with neither has no photo; nothing similar is shown instead.
 */

const COMMONS = "https://commons.wikimedia.org/w/api.php";
const WIKIDATA = "https://www.wikidata.org/w/api.php";

type Tags = Record<string, string>;
const tagsOf = remember<Tags>("osm-tags", 300, 24 * HOUR);
const readTags = (osm: string) =>
  tagsOf(osm, async () => {
    const [found] = await askNominatim<{ extratags?: Tags | null }>("lookup", {
      osm_ids: osm,
      extratags: "1",
    });
    return found?.extratags ?? {};
  });

const wikidataFiles = remember<string | null>("wikidata-photos", 300, 24 * HOUR);
const wikidataFile = (entity: string) =>
  wikidataFiles(entity, async () => {
    const query = new URLSearchParams({
      action: "wbgetclaims",
      entity,
      property: "P18",
      format: "json",
    });
    const data = await getJson<{
      claims?: { P18?: { mainsnak?: { datavalue?: { value?: unknown } } }[] };
    }>(`${WIKIDATA}?${query}`);
    const name = data.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
    return typeof name === "string" ? `File:${name}` : null;
  });

/** The photo's file name on Commons, from the place's own tags or Wikidata. */
async function commonsFile(tags: Tags) {
  const direct = [tags.wikimedia_commons, tags.image].find((value) => /^File:/i.test(value ?? ""));
  if (direct) return direct;
  return /^Q\d+$/.test(tags.wikidata ?? "") ? wikidataFile(tags.wikidata) : null;
}

const plain = (html: string | undefined) =>
  htmlToText(html ?? "")
    .replace(/\s+/g, " ")
    .trim();

const commonsPhotos = remember<PlacePhoto | null>("commons-photos", 300, 24 * HOUR);
const commonsPhoto = (file: string) => commonsPhotos(file, () => readCommonsPhoto(file));

async function readCommonsPhoto(file: string): Promise<PlacePhoto | null> {
  const query = new URLSearchParams({
    action: "query",
    titles: file,
    prop: "imageinfo",
    iiprop: "url|extmetadata",
    iiurlwidth: "960",
    format: "json",
    formatversion: "2",
  });
  const data = await getJson<{
    query?: {
      pages?: {
        imageinfo?: {
          thumburl?: string;
          descriptionurl?: string;
          extmetadata?: Record<string, { value?: string }>;
        }[];
      }[];
    };
  }>(`${COMMONS}?${query}`);
  const info = data.query?.pages?.[0]?.imageinfo?.[0];
  if (!info?.thumburl || !isCommonsPhoto(info.thumburl)) return null;
  const artist = plain(info.extmetadata?.Artist?.value).slice(0, 80);
  const license = plain(info.extmetadata?.LicenseShortName?.value).slice(0, 40);
  return {
    url: info.thumburl,
    credit: [artist, license, "Wikimedia Commons"].filter(Boolean).join(" · "),
    link: info.descriptionurl ?? null,
  };
}

/** Only pictures Commons itself serves are ever fetched by address. */
function isCommonsPhoto(url: string) {
  return /^https:\/\/(upload|thumb)\.wikimedia\.org\/wikipedia\/commons\/[^\s"'<>]+$/.test(url);
}

const websitePhotos = remember<PlacePhoto | null>("website-photos", 200, 24 * HOUR);
const websitePhoto = (href: string) =>
  websitePhotos(href, async () => {
    const { imageUrl } = await readLink(href);
    return imageUrl?.startsWith("https://")
      ? { url: imageUrl, credit: new URL(href).hostname.replace(/^www\./, ""), link: href }
      : null;
  });

const quietly = <T>(work: Promise<T>) => work.catch(() => null);

export async function getExtras(place: {
  osm: string | null;
  website: string | null;
}): Promise<PlaceExtras> {
  const tags = (place.osm && (await quietly(readTags(place.osm)))) || {};
  const website = place.website ?? tags.website ?? tags["contact:website"] ?? null;
  const file = await quietly(commonsFile(tags));
  const href = websiteHref(website);
  const photo =
    (file && (await quietly(commonsPhoto(file)))) || (href && (await quietly(websitePhoto(href))));
  return {
    photo: photo || null,
    phone: firstPhone(tags.phone ?? tags["contact:phone"]),
    website: href,
    hours: tags.opening_hours?.slice(0, DETAIL_TEXT_MAX) ?? null,
  };
}
