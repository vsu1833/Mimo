"use client";

import { ChefHat, Link2, Minus, Plus, UtensilsCrossed } from "lucide-react";
import type { Route } from "next";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { BackLink, PageBar } from "@/components/layout/page-header";
import { Panel, PanelHead, PanelPart, PanelRow, PanelRows } from "@/components/layout/panel";
import { Stage } from "@/components/layout/stage";
import { IconButton, buttonClasses } from "@/components/ui/button";
import { FoldedText } from "@/components/ui/folded-text";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { KindPill } from "@/features/library/components/kind-pill";
import {
  DetailActions,
  DetailPicture,
  EmptyPart,
  OrganizeSection,
  useCoverUpload,
  useTracker,
} from "@/features/library/components/tracker-controls";
import { YourNotes } from "@/features/library/components/your-notes";
import { itemDetails } from "@/features/library/details";
import { itemHost, thumbnailSize, type LibraryItem } from "@/features/library/types";
import { useEditing } from "@/features/library/use-editing";
import { YourReview } from "@/features/reviews/components/your-review";
import { YourTake } from "@/features/reviews/components/your-take";
import { pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";
import { parseIngredient, parseServings, scaleIngredient } from "../ingredients";
import { Method, RecipeTimes } from "./recipe-parts";

const RecipeEditor = dynamic(() => import("./recipe-editor").then((m) => m.RecipeEditor));

/** Scales offered when a recipe doesn't say how many it serves. */
const MULTIPLIERS = [
  { value: "0.5", label: "½×" },
  { value: "1", label: "1×" },
  { value: "2", label: "2×" },
  { value: "3", label: "3×" },
];

/** A recipe: its photo or video on the stage, and in the panel what it takes and how it's made. */
export function RecipeDetail({
  item,
  notes,
  others,
}: {
  item: LibraryItem;
  /** What AI made of the page it was saved from. */
  notes: ReactNode;
  others: ReactNode;
}) {
  const tracker = useTracker(item);
  const cover = useCoverUpload(item);
  const editor = useEditing();
  const details = itemDetails(item);
  const str = (key: string) => (typeof details[key] === "string" ? (details[key] as string) : null);
  const ingredients = (details.ingredients as string[] | undefined) ?? [];
  const steps = (details.instructions as string[] | undefined) ?? [];
  const baseServings = parseServings(str("servings"));
  // A chosen number of servings applies to the recipe as it was; editing the
  // recipe's own servings starts over from the new number.
  const [chosen, setChosen] = useState<{ base: number | null; value: number } | null>(null);
  const servings = chosen && chosen.base === baseServings ? chosen.value : baseServings;
  const setServings = (value: number) => setChosen({ base: baseServings, value });
  const [multiplier, setMultiplier] = useState("1");
  const factor = baseServings && servings ? servings / baseServings : Number(multiplier);

  const size = thumbnailSize(item);
  const original = item.canonicalUrl ?? item.originalUrl;
  const cookHref = `/library/recipes/${item.id}/cook${
    factor !== 1 && servings ? `?servings=${servings}` : factor !== 1 ? `?scale=${factor}` : ""
  }` as Route;

  return (
    <>
      {cover.field}
      <Stage
        label={`About ${item.title}`}
        slides={[
          {
            key: "picture",
            name: "Picture",
            content: (
              <DetailPicture
                item={item}
                cover={cover}
                alt={item.title}
                ratio={size ? Math.max(0.65, Math.min(1.9, size.width / size.height)) : 4 / 3}
                placeholder={<UtensilsCrossed className="size-7" strokeWidth={1.5} aria-hidden />}
              />
            ),
          },
        ]}
        bar={
          <PageBar back={<BackLink href="/library/recipes">Recipes</BackLink>}>
            <DetailActions
              item={item}
              tracker={tracker}
              noun="recipe"
              backHref="/library/recipes"
              onEdit={editor.edit}
              onCover={cover.choose}
            />
          </PageBar>
        }
      >
        <Panel>
          <PanelHead title={item.title} kind={<KindPill type="recipe" />} facts={[str("cuisine")]}>
            <RecipeTimes details={details} className="mt-5" />
            {steps.length || ingredients.length ? (
              <Link href={cookHref} className={buttonClasses({ className: "mt-6 max-sm:w-full" })}>
                <ChefHat aria-hidden />
                Start cooking
              </Link>
            ) : null}
            <YourTake type="recipe" value={tracker} onChange={tracker.change} className="mt-6" />
          </PanelHead>

          {item.description ? (
            <div className="py-7">
              <FoldedText textClassName="text-ink-muted">{item.description}</FoldedText>
            </div>
          ) : null}

          <PanelPart
            id="ingredients"
            title="Ingredients"
            aside={
              !ingredients.length ? null : baseServings && servings ? (
                <ServingsStepper value={servings} onChange={setServings} />
              ) : (
                <SegmentedControl
                  label="How much to make"
                  options={MULTIPLIERS}
                  value={multiplier}
                  onChange={setMultiplier}
                  className="[&>button]:px-2.5"
                />
              )
            }
          >
            {ingredients.length ? (
              // As wide as the longest amount, so that none is broken in two.
              <ul className="-mt-1 grid grid-cols-[fit-content(8rem)_minmax(0,1fr)] gap-x-3 divide-y divide-line">
                {ingredients.map((line, index) => (
                  <IngredientLine key={`${index}:${line}`} line={scaleIngredient(line, factor)} />
                ))}
              </ul>
            ) : (
              <EmptyPart
                text="None saved for this recipe."
                action="Add ingredients"
                onAction={editor.edit}
              />
            )}
            {factor !== 1 && ingredients.length ? (
              <p className="mt-2 text-[0.8125rem] text-ink-muted">
                Amounts are ×{Math.round(factor * 100) / 100}. Times and pan sizes stay as written.
              </p>
            ) : null}
          </PanelPart>

          <PanelPart id="method" title="Method">
            {steps.length ? (
              <Method steps={steps} />
            ) : (
              <EmptyPart
                text="No steps saved for this recipe."
                action="Add the method"
                onAction={editor.edit}
              />
            )}
          </PanelPart>

          {original ? (
            <PanelRows>
              <PanelRow icon={Link2} href={original}>
                Original on {item.source ?? itemHost(item) ?? "the source site"}
              </PanelRow>
            </PanelRows>
          ) : null}

          {notes}

          <div className="grid gap-7 pt-7 pb-10">
            <OrganizeSection item={item} />
            <YourReview item={item} progress={tracker} />
            {others}
            <YourNotes item={item} placeholder="Tweaks, substitutions, what to buy…" />
          </div>
        </Panel>
      </Stage>

      {editor.editing ? <RecipeEditor item={item} onClose={editor.close} /> : null}
    </>
  );
}

function IngredientLine({ line }: { line: string }) {
  const parsed = parseIngredient(line);
  return (
    <li className="col-span-2 grid grid-cols-subgrid py-2.5 text-[0.9375rem] leading-snug">
      {parsed.quantity ? (
        <span className="font-medium text-ink tabular-nums">{parsed.quantity}</span>
      ) : null}
      <span className={cn("min-w-0 break-words text-ink", !parsed.quantity && "col-span-2")}>
        {parsed.name || line}
      </span>
    </li>
  );
}

function ServingsStepper({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="-mr-2 inline-flex items-center">
      <IconButton
        label="Fewer servings"
        size="sm"
        disabled={value <= 1}
        onClick={() => onChange(Math.max(1, value - 1))}
      >
        <Minus aria-hidden />
      </IconButton>
      <span className="min-w-20 text-center text-sm text-ink tabular-nums" aria-live="polite">
        {pluralize(value, "serving")}
      </span>
      <IconButton
        label="More servings"
        size="sm"
        disabled={value >= 100}
        onClick={() => onChange(Math.min(100, value + 1))}
      >
        <Plus aria-hidden />
      </IconButton>
    </div>
  );
}
