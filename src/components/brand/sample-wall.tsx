import Image from "next/image";
import { cn } from "@/lib/utils";

type Sample =
  | { kind: "picture"; src: string; ratio: string; title: string; type: string; first?: boolean }
  | { kind: "quote"; text: string; by: string }
  | { kind: "note"; title: string; text: string };

const columns: Sample[][] = [
  [
    {
      kind: "picture",
      src: "/fixtures/recipe-buns.jpg",
      ratio: "aspect-[4/5]",
      title: "Cardamom buns",
      type: "Recipe",
      first: true,
    },
    { kind: "quote", text: "Attention is the beginning of devotion.", by: "Mary Oliver" },
  ],
  [
    { kind: "note", title: "Sunday in Lisbon", text: "Coffee first, then the river. Bring cash." },
    {
      kind: "picture",
      src: "/fixtures/film-paper-moons.jpg",
      ratio: "aspect-[2/3]",
      title: "Paper Moons",
      type: "Film",
      first: true,
    },
  ],
  [
    {
      kind: "picture",
      src: "/fixtures/place-cafe-lumen.jpg",
      ratio: "aspect-[4/3]",
      title: "Café Lumen",
      type: "Place",
      first: true,
    },
    {
      kind: "picture",
      src: "/fixtures/recipe-miso-pasta.jpg",
      ratio: "aspect-[4/5]",
      title: "Miso butter pasta",
      type: "Recipe",
    },
  ],
];

/** A few things someone might keep, laid out the way the library shows them. */
export function SampleWall({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("grid grid-cols-3 gap-3 sm:gap-4", className)}>
      {columns.map((samples, index) => (
        <div key={index} className="grid min-w-0 content-start gap-3 sm:gap-4">
          {samples.map((sample) =>
            sample.kind === "picture" ? (
              <div key={sample.title} className="min-w-0">
                <div
                  className={cn(
                    "relative overflow-hidden rounded-card bg-surface-sunken",
                    sample.ratio,
                  )}
                >
                  <Image
                    src={sample.src}
                    alt=""
                    fill
                    sizes="(min-width: 1024px) 16rem, 33vw"
                    preload={sample.first}
                    className="object-cover"
                  />
                </div>
                <p className="mt-2 truncate text-[0.8125rem] font-medium text-ink sm:text-sm">
                  {sample.title}
                </p>
                <p className="truncate text-xs text-ink-muted sm:text-[0.8125rem]">{sample.type}</p>
              </div>
            ) : sample.kind === "quote" ? (
              <div
                key={sample.by}
                className="rounded-card border border-line bg-surface p-3 sm:p-4"
              >
                <p className="font-serif text-lg leading-snug text-balance text-ink sm:text-xl">
                  “{sample.text}”
                </p>
                <p className="mt-2 text-xs text-ink-muted sm:text-[0.8125rem]">{sample.by}</p>
              </div>
            ) : (
              <div
                key={sample.title}
                className="rounded-card border border-line bg-surface p-3 sm:p-4"
              >
                <p className="text-[0.8125rem] font-medium text-ink sm:text-sm">{sample.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted sm:text-[0.8125rem]">
                  {sample.text}
                </p>
              </div>
            ),
          )}
        </div>
      ))}
    </div>
  );
}
