import { ExternalLink, Link2 } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { OnStage, PictureEdge } from "@/components/layout/on-stage";
import { PageBar } from "@/components/layout/page-header";
import {
  Panel,
  panelCard,
  PanelHead,
  PanelPart,
  PanelRow,
  PanelRows,
} from "@/components/layout/panel";
import { StageFrame } from "@/components/layout/stage-frame";
import { quoteClasses, TitleOnStage, WordsOnStage } from "@/components/layout/words-on-stage";
import { Avatar } from "@/components/ui/avatar";
import { buttonClasses, textLinkClasses } from "@/components/ui/button";
import { Day } from "@/components/ui/day";
import { FactList } from "@/components/ui/fact-list";
import { Photo } from "@/components/ui/photo";
import { Rating } from "@/components/ui/rating";
import { ShareButton } from "@/components/ui/share-button";
import { KindPill } from "@/features/library/components/kind-pill";
import { CreditOnPicture, PhotoCredit } from "@/features/library/components/photo-credit";
import { isLibraryType, itemTypeMeta } from "@/features/library/item-types";
import { isMediaType } from "@/features/library/tracker-schema";
import { Method, RecipeTimes } from "@/features/recipes/components/recipe-parts";
import { cn } from "@/lib/utils";
import {
  isOrderedDetail,
  PUBLIC_DETAIL_KEYS,
  publicDetailLabel,
  quoteSource,
  recommendationHeading,
  whatTheyDid,
} from "../public-details";
import { recommendationPath, type PublicImage, type PublicRecommendation } from "../types";

const WEB_ADDRESS = /^https?:\/\/\S+$/i;

/**
 * A post's own page: what it's about on the stage, and in the panel who shared
 * it and what they think, the rest of what they shared, and the conversation.
 * Shows only what was approved: nothing here reads the saved item it came from.
 */
export function RecommendationView({
  recommendation: rec,
  back,
  keep,
  follow,
  engagement,
  menu,
  comments,
  location,
  collections,
  others,
}: {
  recommendation: PublicRecommendation;
  /** Where the way back leads. */
  back: ReactNode;
  /** Adds the same thing to the reader's own library (absent for the author themselves). */
  keep?: ReactNode;
  /** Follow button for the author (absent for the author themselves). */
  follow?: ReactNode;
  /** Like and comment controls. */
  engagement?: ReactNode;
  /** At the top: managing it for its owner, reporting and blocking for others. */
  menu?: ReactNode;
  /** The conversation. */
  comments?: ReactNode;
  /** Where it is, for places whose owner shares that. */
  location?: ReactNode;
  /** The public collections it's in. */
  collections?: ReactNode;
  /** Other posts about the same thing. */
  others?: ReactNode;
}) {
  const quote = rec.type === "quote";
  const { line, byline, said } = recommendationHeading(rec.type, rec.details);
  const [kind, ...facts] = line;
  const keys = PUBLIC_DETAIL_KEYS[rec.type].filter((key) => key in rec.details);
  const listings = keys.flatMap((key) => {
    const items = rec.details[key];
    if (!Array.isArray(items)) return [];
    return [
      <PanelPart key={key} id={`list-${key}`} title={publicDetailLabel(rec.type, key)}>
        <Listing items={items} ordered={isOrderedDetail(rec.type, key)} />
      </PanelPart>,
    ];
  });
  const details = keys.flatMap((key) => {
    const value = rec.details[key];
    return typeof value === "string" && !said.includes(key)
      ? [{ name: publicDetailLabel(rec.type, key), value: <Value>{value}</Value> }]
      : [];
  });
  // An article or a video is somewhere else: opening it is what people came for.
  const opens = rec.sourceUrl && !isLibraryType(rec.type) ? rec.sourceUrl : null;
  // What's a quote or a note is read on the stage.
  const onStage = quote || (rec.type === "note" && !rec.cover);
  const repeats =
    onStage &&
    (!rec.description ||
      rec.description.trim().toLowerCase().startsWith(rec.title.trim().toLowerCase()));

  return (
    <StageFrame
      as="article"
      label={`About ${rec.title}`}
      bar={<PageBar back={back}>{menu}</PageBar>}
      picture={
        onStage ? (
          <Words rec={rec} />
        ) : rec.cover ? (
          <Picture picture={rec.cover} rec={rec} />
        ) : (
          <TitleOnStage
            icon={itemTypeMeta[rec.type].icon}
            title={rec.title}
            from={opens ? rec.source : byline}
          />
        )
      }
    >
      <Panel>
        <PanelHead
          title={rec.title}
          hideTitle={repeats}
          kind={
            <Link
              href={`/explore?type=${rec.type}`}
              title={`More ${itemTypeMeta[rec.type].plural.toLowerCase()} people shared`}
              className="rounded-full transition-opacity hover:opacity-80"
            >
              <KindPill type={rec.type} label={kind} />
            </Link>
          }
          facts={[...facts, byline]}
        >
          <Shared rec={rec} follow={follow} />
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {opens ? (
              <a
                href={opens}
                target="_blank"
                rel="noopener noreferrer nofollow ugc"
                className={buttonClasses({ className: "max-w-full min-w-0 shrink" })}
              >
                <ExternalLink aria-hidden />
                <span className="truncate">Open on {rec.source ?? "the original site"}</span>
              </a>
            ) : null}
            {keep}
            <ShareButton path={recommendationPath(rec.id)} title={rec.title} />
            {engagement}
          </div>
          {rec.type === "recipe" ? <RecipeTimes details={rec.details} className="mt-6" /> : null}
        </PanelHead>

        {rec.description && !onStage ? (
          <p className="py-7 text-[0.9375rem] leading-relaxed text-pretty break-words whitespace-pre-line text-ink-muted">
            {rec.description}
          </p>
        ) : null}
        {listings}
        {details.length ? (
          <PanelPart id="details" title="Details">
            <FactList facts={details} className="-mt-1.5" />
          </PanelPart>
        ) : null}
        {location ? <div className="py-7">{location}</div> : null}
        {rec.sourceUrl && !opens ? (
          <PanelRows>
            <PanelRow icon={Link2} href={rec.sourceUrl}>
              Original on {rec.source ?? "the source site"}
            </PanelRow>
          </PanelRows>
        ) : null}

        <div className="grid gap-7 pt-7 pb-10">
          {collections}
          {others}
          {comments}
          {/* On a cover it would hide what's written there. */}
          {rec.cover?.credit && isMediaType(rec.type) ? (
            <PhotoCredit credit={rec.cover.credit} label="Image" />
          ) : null}
        </div>
      </Panel>
    </StageFrame>
  );
}

/** Who shared it, and what they think of it. */
function Shared({ rec, follow }: { rec: PublicRecommendation; follow?: ReactNode }) {
  const { author } = rec;
  return (
    <section aria-label={`What ${author.displayName} says`} className={cn(panelCard, "mt-6")}>
      <div className="flex items-center gap-3">
        <Link
          href={`/u/${author.username}` as Route}
          className="group/author flex min-w-0 flex-1 items-center gap-3 rounded-control focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
        >
          <span aria-hidden className="flex shrink-0">
            <Avatar name={author.displayName} src={author.avatarUrl} size="md" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold text-ink underline-offset-4 group-hover/author:underline">
              {author.displayName}
            </span>
            <span className="block truncate text-xs text-ink-subtle">
              {whatTheyDid(rec.type, rec.experience)}
              {rec.publishedAt ? (
                <>
                  {" · "}
                  <Day at={rec.publishedAt} />
                </>
              ) : null}
            </span>
          </span>
        </Link>
        {follow ? <span className="shrink-0">{follow}</span> : null}
      </div>
      {rec.rating ? <Rating value={rec.rating} size="md" className="mt-3 flex" /> : null}
      {rec.caption ? (
        <blockquote className="mt-2.5 text-[0.9375rem] leading-relaxed text-pretty break-words whitespace-pre-line text-ink">
          {rec.caption}
        </blockquote>
      ) : null}
    </section>
  );
}

function Picture({ picture, rec }: { picture: PublicImage; rec: PublicRecommendation }) {
  const Icon = itemTypeMeta[rec.type].icon;
  const media = isMediaType(rec.type);
  const natural =
    picture.width && picture.height ? picture.width / picture.height : media ? 2 / 3 : 4 / 3;
  return (
    <OnStage
      ratio={Math.min(2.4, Math.max(media ? 0.6 : 0.5, natural))}
      widest={picture.width ? `${picture.width * 1.6}px` : undefined}
      className="flex items-center justify-center"
    >
      <Photo
        src={picture.src}
        alt={media ? `Cover of ${rec.title}` : rec.title}
        fill
        sizes={media ? "(min-width: 1024px) 30vw, 60vw" : "(min-width: 1024px) 55vw, 100vw"}
        preload
        className="object-cover"
        instead={<Icon className="size-6 text-ink-subtle" strokeWidth={1.5} aria-hidden />}
      />
      <PictureEdge />
      {picture.credit && !media ? <CreditOnPicture credit={picture.credit} /> : null}
    </OnStage>
  );
}

/** A quote or a note: the words are all there is to it. */
function Words({ rec }: { rec: PublicRecommendation }) {
  const text = (rec.description ?? rec.title).trim();
  const source = rec.type === "quote" ? quoteSource(rec.details) : null;
  return (
    <WordsOnStage>
      {rec.type === "quote" ? (
        <figure>
          <blockquote className={quoteClasses(text)}>“{text}”</blockquote>
          {source ? (
            <figcaption className="mt-5 text-[0.9375rem] text-ink-muted">{source}</figcaption>
          ) : null}
        </figure>
      ) : (
        <p className="text-[1.0625rem] leading-relaxed text-pretty break-words whitespace-pre-wrap text-ink">
          {text}
        </p>
      )}
    </WordsOnStage>
  );
}

/** Ingredients, steps and the like. */
function Listing({ items, ordered }: { items: string[]; ordered: boolean }) {
  if (ordered) return <Method steps={items} />;
  return (
    <ul className="-mt-1 divide-y divide-line">
      {items.map((item, index) => (
        <li
          key={`${index}:${item}`}
          className="py-2.5 text-[0.9375rem] leading-snug break-words text-ink"
        >
          {item}
        </li>
      ))}
    </ul>
  );
}

/** A detail, which leads there when it's an address on the web. */
function Value({ children: value }: { children: string }) {
  if (!WEB_ADDRESS.test(value)) return value;
  return (
    <a
      href={value}
      target="_blank"
      rel="noopener noreferrer nofollow ugc"
      className={cn(textLinkClasses, "break-all")}
    >
      {value.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "")}
    </a>
  );
}
