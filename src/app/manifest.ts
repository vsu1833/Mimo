import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: siteConfig.name,
    short_name: siteConfig.name,
    description: siteConfig.description,
    start_url: "/",
    display: "standalone",
    background_color: "#f8f5f0",
    theme_color: "#f8f5f0",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
    // Once it's installed on a phone, it's in the Share menu of every other app.
    share_target: {
      action: "/save",
      method: "GET",
      params: { title: "title", text: "text", url: "url" },
    },
  };
}
