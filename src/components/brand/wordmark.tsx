import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";

/** The beak and the two dashes: the same orange on light and dark. */
const ORANGE = "#ff9812";

/** The logo's M, a penguin. Its face is open: it shows what's behind it. */
const PENGUIN =
  "M179 116c-76 5-124 54-150 122c-16 40-26 93-28 137c-2 25-4 83 17 101c24 20 86 15 112-2c-43-66-17-183 52-221c61-35 118 9 140 67c6 0 12 0 17 0c18-53 74-96 127-55c23 18 37 51 41 81c3 23-1 47-8 69c-7 20-19 38-29 56c25 16 78 20 104 6c27-15 27-56 27-82c0-45-4-95-16-138c-8-31-20-61-42-84c-46-47-117-49-172-20c-11-8-22-15-34-20c12-12 32-34 21-52c-14-20-54-6-71 5c5-9 10-17 14-26c10-29-11-41-36-32c-39 12-72 51-86 88zM186 324.7a47.3 47.3 0 0 1 84.2-6.1a8.3 8.3 0 0 1-13.2 9.9l-.1 .1a36 36 0 0 0-56.1 4.1l-.2-.1a8.3 8.3 0 0 1-14.6-7.9zM387.1 317a44.5 44.5 0 0 1 78.7 1.1a8.2 8.2 0 0 1-13.6 8.8l-.2 .1a33.3 33.3 0 0 0-50.8-1.4a8.3 8.3 0 0 1-14.1-8.6z";
const BEAK =
  "M294.5 340.2a63.4 63.4 0 0 1 73.1 0a8 8 0 0 1 2.8 9.6a50.3 50.3 0 0 1-32.7 29a24.5 24.5 0 0 1-13.3 0a50.3 50.3 0 0 1-32.7-29a8 8 0 0 1 2.8-9.6z";
const DASHES =
  "M435.9 8.9a14.5 14.5 0 1 1 26.3 12l-27.1 53.4a12 12 0 0 1-21.7-9.9zM514.4 53.6a13.3 13.3 0 1 1 14.9 22.1l-44.7 28.1a11.7 11.7 0 0 1-13.1-19.4z";
const IMI =
  "M678 217c-53-1-62 39-65 83c-2 30-2 63-1 94c2 39 8 95 61 94c48-2 60-51 64-90c4-32 4-67 3-99c-2-45-10-81-62-82zM683 74c-23 0-43 11-56 29c-30 41-2 92 48 94c51 3 92-48 64-94c-13-19-34-29-56-29zM868 229c-5-19-19-32-38-36c-17-4-34 0-47 12c-20 17-25 51-28 76c-5 44-8 123 5 166c15 47 66 52 90 25c23-26 19-75 24-107c3-14 7-33 19-42c6-5 15-6 23-2c35 17-5 121 43 146c16 9 42 9 58-2c26-19 27-69 30-98c7-62 46-62 53-16c6 36-10 104 22 128c23 17 63 12 82-10c14-17 17-39 19-60c4-38 4-80-2-116c-8-51-32-97-87-105c-46-7-84 15-107 53c-27-67-122-74-159-12zM1306 217c-55-1-66 35-68 82c-2 34-3 71 0 106c3 43 13 84 66 82c52-1 65-53 69-95c4-34 4-68 0-101c-5-44-19-73-67-74zM1304 71c-22 0-47 12-59 30c-32 46 7 96 58 96c35 0 67-24 69-61c1-39-32-65-68-65z";

/** The logo. It takes the colour of the text, so it's light in the dark theme. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 1376 488"
      className={cn("h-7 w-auto text-ink", className)}
      role="img"
      aria-label={siteConfig.name}
    >
      <path d={PENGUIN + IMI} fill="currentColor" />
      <path d={BEAK + DASHES} fill={ORANGE} />
    </svg>
  );
}

/** The penguin alone, where there's no room for the name. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 24 601 464" className={className} aria-hidden>
      <path d={PENGUIN} fill="currentColor" />
      <path d={BEAK} fill={ORANGE} />
    </svg>
  );
}
