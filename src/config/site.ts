import { env } from "@/lib/env";
import { APP_NAME } from "./name";

/** What pages, link previews and the installed app say about the product. */
export const siteConfig = {
  name: APP_NAME,
  description:
    "Save anything you find on the internet and see what's in it. Keep track of what you watch, read, play, cook and visit, and share what's worth sharing.",
  url: env.NEXT_PUBLIC_APP_URL,
} as const;
