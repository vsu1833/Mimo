import { cn } from "@/lib/utils";

/** Whose photo it is, as its license (or plain courtesy) asks. */
export function PhotoCredit({
  credit,
  label = "Photo",
  className,
}: {
  credit: { text: string; url: string | null };
  /** A poster or a cover isn't a photo. */
  label?: "Photo" | "Image";
  className?: string;
}) {
  return (
    <p title={credit.text} className={cn("text-xs break-words text-ink-subtle", className)}>
      {label}:{" "}
      {credit.url ? (
        <a
          href={credit.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="hover:underline"
        >
          {credit.text}
        </a>
      ) : (
        credit.text
      )}
    </p>
  );
}

/** The same in a corner of the picture, on one line. */
export function CreditOnPicture(props: Omit<Parameters<typeof PhotoCredit>[0], "className">) {
  return (
    <PhotoCredit
      {...props}
      className="absolute bottom-2 left-2 z-10 max-w-[calc(100%-1rem)] truncate rounded-control bg-black/60 px-2 py-1 text-[0.6875rem] leading-tight text-white/90"
    />
  );
}
