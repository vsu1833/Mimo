import { env } from "@/lib/env";

/**
 * Product identity. "Keepsake" is a working name; change it here and it
 * propagates to metadata, the wordmark and the manifest.
 */
export const siteConfig = {
  name: "Keepsake",
  tagline: "Save what you love. Share what matters. Discover what others love.",
  description:
    "A free personal memory and social discovery platform. Save anything from the internet, organize it with AI, and share the things you love.",
  url: env.NEXT_PUBLIC_APP_URL,
} as const;
