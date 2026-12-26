"use client";

import { Download, ExternalLink, RefreshCw } from "lucide-react";
import dynamic from "next/dynamic";
import { useState, type ReactNode } from "react";
import { OnStage, PictureEdge } from "@/components/layout/on-stage";
import { BackLink, PageBar } from "@/components/layout/page-header";
import { Panel, PanelGroup, PanelHead, PanelPart } from "@/components/layout/panel";
import { Stage } from "@/components/layout/stage";
import { quoteClasses, TitleOnStage, WordsOnStage } from "@/components/layout/words-on-stage";
import { Button, buttonClasses, textLinkClasses } from "@/components/ui/button";
import { Day } from "@/components/ui/day";
import { FactList } from "@/components/ui/fact-list";
import { FoldedText } from "@/components/ui/folded-text";
import { Photo } from "@/components/ui/photo";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ownTextKind } from "@/features/enrichment/own-text";
import { KindPill } from "@/features/library/components/kind-pill";
import {
  DetailActions,
  OrganizeSection,
  useCoverUpload,
  useTracker,
  type Tracker,
} from "@/features/library/components/tracker-controls";
import { usePlayer, VideoPlayer } from "@/features/library/components/video-player";
import { YourNotes } from "@/features/library/components/your-notes";
import type { ItemContent } from "@/features/library/data";
import { detailFields, itemDetails, itemLinkInfo, readingOf } from "@/features/library/details";
import {
  itemTypeMeta,
  statusesFor,
  statusLabel,
  type ItemStatus,
} from "@/features/library/item-types";
import { describeLink, youtubeId } from "@/features/library/links";
import { SAVED_PATH } from "@/features/library/paths";
import {
  assetUrl,
  itemHost,
  itemImage,
  originalFile,
  quoteAttribution,
  quoteSourceTitle,
  thumbnailSize,
  titleRepeatsText,
  type LibraryItem,
} from "@/features/library/types";
import { useEditing } from "@/features/library/use-editing";
import { useReadAgain } from "@/features/library/use-read-again";
import { YourReview } from "@/features/reviews/components/your-review";
import { cn } from "@/lib/utils";
import { savedFacts, savedHeadline } from "../headline";
import { notesState, type AiSetup } from "../notes-state";
import { AiNotesSection, NotesAreOff } from "./ai-notes";
import { StateLine, Topics } from "./note-parts";
import { PageParts } from "./page-parts";
import { ADD_TEXT, AddTextForm, SourceText } from "./source-text";
import { suggestedType, TypeSuggestion } from "./type-suggestion";

const EditItemDialog = dynamic(() =>
  import("@/features/library/components/edit-item-dialog").then((m) => m.EditItemDialog),
);

interface DetailProps {
  item: LibraryItem;
  content: ItemContent;
  ai: AiSetup;
  others: ReactNode;
}

/**
 * Something that was saved: a link, a file, or one's own words. It's on the
 * stage to watch, look at or read, and in the panel is what it's about.
 */
export function SavedDetail(props: DetailProps) {
  const { item } = props;
  const own = item.type === "note" || item.type === "quote";
  return own ? <Words {...props} /> : <Capture {...props} />;
}

/** The way back, and what can be done to it. */
function Bar({
  item,
  tracker,
  onEdit,
  onCover,
}: {
  item: LibraryItem;
  tracker: Tracker;
  onEdit: () => void;
  onCover?: () => void;
}) {
  const { label } = itemTypeMeta[item.type];
  return (
    <PageBar back={<BackLink href={SAVED_PATH}>Saved</BackLink>}>
      <DetailActions
        item={item}
        tracker={tracker}
        noun={item.type === "pdf" ? label : label.toLowerCase()}
        backHref={SAVED_PATH}
        onEdit={onEdit}
        onCover={onCover}
      />
    </PageBar>
  );
}

/** What's their own about it: its collections and tags, what they think, and the facts. */
function Yours({
  item,
  noted = true,
  others,
}: {
  item: LibraryItem;
  noted?: boolean;
  others: ReactNode;
}) {
  const facts = savedFacts(item);
  return (
    <div className="grid gap-7 pt-7 pb-10">
      <OrganizeSection item={item} />
      <YourReview item={item} />
      {others}
      {noted ? <YourNotes item={item} placeholder="Why you saved it, what to remember…" /> : null}
      {facts.length ? (
        <PanelGroup id="details" label="Details">
          <FactList
            className="-mt-1.5"
            facts={facts.map((fact) => ({
              name: fact.name,
              value:
                "at" in fact ? (
                  <Day at={fact.at} />
                ) : fact.href ? (
                  <a
                    href={fact.href}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className={cn(textLinkClasses, "break-words")}
                  >
                    {fact.value}
                  </a>
                ) : (
                  fact.value
                ),
            }))}
          />
        </PanelGroup>
      ) : null}
    </div>
  );
}

/** A note or a quote: the words are all there is to it. */
function Words({ item, others }: DetailProps) {
  const tracker = useTracker(item);
  const editor = useEditing();
  const text = item.description?.trim() || item.title;
  const said = [quoteAttribution(item), quoteSourceTitle(item)].filter(Boolean).join(", ");
  const { written } = savedHeadline(item);
  return (
    <>
      <Stage
        label={`About this ${item.type}`}
        slides={[
          {
            key: "words",
            name: itemTypeMeta[item.type].label,
            content: (
              <WordsOnStage>
                {item.type === "quote" ? (
                  <figure>
                    <blockquote className={quoteClasses(text)}>“{text}”</blockquote>
                    {said ? (
                      <figcaption className="mt-5 text-[0.9375rem] text-ink-muted">
                        {said}
                      </figcaption>
                    ) : null}
                  </figure>
                ) : (
                  <p className="text-[1.0625rem] leading-relaxed text-pretty break-words whitespace-pre-wrap text-ink">
                    {text}
                  </p>
                )}
              </WordsOnStage>
            ),
          },
        ]}
        // Words don't have a picture.
        bar={<Bar item={item} tracker={tracker} onEdit={editor.edit} />}
      >
        <Panel>
          <PanelHead
            title={item.title}
            hideTitle={!item.description?.trim() || titleRepeatsText(item)}
            kind={<KindPill type={item.type} />}
            facts={[item.type === "quote" ? said : null, written ? <Day at={written} /> : null]}
          />
          <Yours item={item} noted={Boolean(item.notes)} others={others} />
        </Panel>
      </Stage>
      {editor.editing ? <EditItemDialog item={item} onClose={editor.close} /> : null}
    </>
  );
}

/** Pictures are shown on the stage at most this many times larger than they are. */
const ENLARGED_MAX = 1.6;

/** A link or a file. */
function Capture({ item, content, ai, others }: DetailProps) {
  const { notes, text } = content;
  const tracker = useTracker(item);
  const cover = useCoverUpload(item);
  const editor = useEditing();
  const { playing, play } = usePlayer();
  const [adding, setAdding] = useState(false);
  // A picture elsewhere may be gone by now.
  const [broken, setBroken] = useState<string | null>(null);
  const link = itemLinkInfo(item);
  const address = item.canonicalUrl ?? item.originalUrl;
  const video = address ? youtubeId(address) : null;
  const file = originalFile(item);
  const image = itemImage(item);
  const picture = image && image !== broken ? image : null;
  const size = thumbnailSize(item);
  const { label, facts } = savedHeadline(item);
  const details = itemDetails(item);
  const lists = detailFields(item.type).filter((field) => field.kind === "list");
  const topicless = !notes.ai && link.topics.length > 0;

  // What's said in a video, or what a post says, is often shown to people only.
  const missing = address && !text ? ownTextKind(address, item.type) : null;
  // A transcript or a paper is long, and there for making notes from; without a
  // service it isn't worth asking for.
  const long = missing === "transcript" || Boolean(link.paper);
  const wanted = missing && (!long || ai.seesOwn);
  const form =
    adding && missing ? (
      <AddTextForm item={item} kind={missing} ai={ai} onDone={() => setAdding(false)} />
    ) : null;
  const addText =
    wanted && !form ? { label: ADD_TEXT[missing].action, open: () => setAdding(true) } : null;
  // Asked for once, where the lack of it is felt.
  const state = notesState(item, notes.ai, ai);
  const askedByNotes = ai.seesOwn && (state === "opted_out" || state === "too_little");
  const problem = pageProblem(item);
  const chapters = video ? play : undefined;

  const shown = video ? (
    <VideoPlayer
      id={video}
      title={item.title}
      picture={
        picture ? (
          <Photo
            src={picture}
            fill
            preload
            sizes="(min-width: 1024px) 55vw, 100vw"
            onError={() => setBroken(picture)}
            className="object-cover"
          />
        ) : null
      }
      startsAt={link.startSeconds ?? 0}
      playing={playing}
      onPlay={play}
    />
  ) : picture ? (
    <OnStage
      // Nearly every page's picture has the shape they're shared in, 1200 by 630.
      ratio={size ? Math.max(0.4, Math.min(3, size.width / size.height)) : 1200 / 630}
      widest={size ? `${size.width * ENLARGED_MAX}px` : undefined}
    >
      <Photo
        src={picture}
        alt={item.type === "image" ? item.title : ""}
        fill
        preload
        sizes="(min-width: 1024px) 55vw, 100vw"
        onError={() => setBroken(picture)}
        className="object-contain"
      />
      <PictureEdge />
    </OnStage>
  ) : (
    <TitleOnStage icon={itemTypeMeta[item.type].icon} title={item.title} from={itemHost(item)} />
  );

  return (
    <>
      {cover.field}
      <Stage
        label={`About ${item.title}`}
        slides={[{ key: "it", name: label, content: shown }]}
        bar={
          <Bar
            item={item}
            tracker={tracker}
            onEdit={editor.edit}
            // A picture is its own picture.
            onCover={item.type === "image" ? undefined : cover.choose}
          />
        }
      >
        <Panel>
          <PanelHead
            title={item.title}
            kind={<KindPill type={item.type} label={label} />}
            facts={facts}
          >
            <div className="mt-6 flex flex-wrap items-center gap-2">
              {address ? (
                <a
                  href={address}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className={buttonClasses()}
                >
                  <ExternalLink aria-hidden />
                  {openLabel(item, address)}
                </a>
              ) : file ? (
                <a
                  href={assetUrl(file.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClasses()}
                >
                  <ExternalLink aria-hidden />
                  Open the file
                </a>
              ) : null}
              {file ? (
                <a
                  href={assetUrl(file.id, { download: true })}
                  aria-label={`Download ${file.fileName ?? "the file"}`}
                  className={buttonClasses({ variant: "secondary" })}
                >
                  <Download aria-hidden />
                  Download
                </a>
              ) : null}
            </div>
            <Progress item={item} tracker={tracker} />
          </PanelHead>

          <Description item={item} />
          {problem ? (
            <div className="py-7">
              <PageProblem item={item} problem={problem} addText={askedByNotes ? null : addText} />
            </div>
          ) : null}
          {state === "none" || state === "off" ? null : (
            <div className="py-7">
              <AiNotesSection
                item={item}
                notes={notes.ai}
                ai={ai}
                onPlay={chapters}
                addText={askedByNotes ? addText : null}
              />
            </div>
          )}
          {form ? <div className="py-7">{form}</div> : null}
          {lists.map(({ key, label: name, ordered }) => {
            const entries = Array.isArray(details[key]) ? details[key] : [];
            const List = ordered ? "ol" : "ul";
            return entries.length ? (
              <PanelPart key={key} id={`list-${key}`} title={name}>
                <List
                  className={cn(
                    "grid gap-2 pl-5 text-[0.9375rem] leading-relaxed text-ink marker:text-ink-subtle",
                    ordered ? "list-decimal" : "list-disc",
                  )}
                >
                  {entries.map((entry, index) => (
                    <li key={`${index}:${entry}`} className="pl-0.5 break-words">
                      {entry}
                    </li>
                  ))}
                </List>
              </PanelPart>
            ) : null;
          })}
          {notes.page ? (
            <PageParts
              page={notes.page}
              address={notes.page.address ?? address}
              covered={{
                sections: Boolean(notes.ai?.sections.length),
                features: Boolean(notes.ai?.offers.length),
              }}
              onPlay={chapters}
            />
          ) : null}
          {topicless ? (
            <div className="py-7">
              <Topics topics={link.topics} />
            </div>
          ) : null}
          {text ? (
            <div className="py-7">
              <SourceText key={`${text.kind}:${text.byHand}`} item={item} text={text} />
            </div>
          ) : addText && !problem && !askedByNotes && state !== "reading" ? (
            <p className="py-7 text-sm leading-relaxed text-ink-muted">
              {link.transcript?.note ? `${link.transcript.note} ` : ""}
              <AddTextLink {...addText} />
            </p>
          ) : null}
          {state === "off" ? (
            <div className="py-5">
              <NotesAreOff item={item} ai={ai} hasText={Boolean(text)} />
            </div>
          ) : null}

          <Yours item={item} others={others} />
        </Panel>
      </Stage>
      {editor.editing ? <EditItemDialog item={item} onClose={editor.close} /> : null}
    </>
  );
}

/** What its page says about it, and what it seems to be if that's not how it was saved. */
function Description({ item }: { item: LibraryItem }) {
  const suggestion = suggestedType(item);
  if (!item.description && !suggestion) return null;
  return (
    <div className="grid gap-5 py-7">
      {item.description ? (
        <FoldedText textClassName="text-ink-muted">{item.description}</FoldedText>
      ) : null}
      {suggestion ? <TypeSuggestion item={item} type={suggestion} /> : null}
    </div>
  );
}

/** "Open on YouTube", "Open nytimes.com" */
function openLabel(item: LibraryItem, address: string) {
  const { platform, source } = describeLink(address);
  if (platform && source) return `Open on ${source}`;
  const host = itemHost(item);
  return host && host.length <= 28 ? `Open ${host}` : "Open the original";
}

/** To read, reading, read: only for what one gets through. */
function Progress({ item, tracker }: { item: LibraryItem; tracker: Tracker }) {
  const statuses = statusesFor(item.type, tracker.status);
  if (!statuses.length) return null;
  return (
    <SegmentedControl<ItemStatus>
      label="Where you are with it"
      className="mt-6"
      value={tracker.status}
      onChange={(status) => {
        if (status !== tracker.status) tracker.change({ status });
      }}
      options={statuses.map((value) => ({ value, label: statusLabel(item.type, value) ?? value }))}
    />
  );
}

/** Why its page couldn't be read, or not all of it. The link is kept either way. */
function pageProblem(item: LibraryItem) {
  const { status, error } = item.enrichment;
  if (status === "pending" || status === "processing") return null;
  const { ai, notes } = readingOf(item);
  // What went wrong with the AI is said where its notes would be.
  const failed = (status === "failed" || status === "partial") && ai !== "failed" ? error : null;
  return failed ?? notes[0] ?? null;
}

function PageProblem({
  item,
  problem,
  addText,
}: {
  item: LibraryItem;
  problem: string;
  addText: { label: string; open: () => void } | null;
}) {
  const { pending, readAgain } = useReadAgain(item.id);
  return (
    <StateLine
      action={
        // A page that wasn't reached may be back; one that keeps us out will again.
        item.enrichment.status === "failed" ? (
          <Button size="sm" variant="secondary" disabled={pending} onClick={readAgain}>
            <RefreshCw aria-hidden />
            Try again
          </Button>
        ) : null
      }
    >
      {problem}
      {addText ? (
        <>
          {" "}
          <AddTextLink {...addText} />
        </>
      ) : null}
    </StateLine>
  );
}

function AddTextLink({ label, open }: { label: string; open: () => void }) {
  return (
    <button type="button" onClick={open} className={textLinkClasses}>
      {label}
    </button>
  );
}
