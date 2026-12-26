import type { Metadata } from "next";
import { Suspense } from "react";
import { FromCommunity } from "@/features/community/components/from-community";
import { HomeView } from "@/features/home/components/home-view";
import { getHome } from "@/features/home/data";
import { keepForViewer } from "@/lib/server/viewer-cache";

export const metadata: Metadata = { title: "Home" };

export default function HomePage() {
  // Not awaited: saving something works before the library has arrived.
  return (
    <HomeView
      home={readHome()}
      community={
        <Suspense fallback={null}>
          <FromCommunity />
        </Suspense>
      }
    />
  );
}

async function readHome() {
  "use cache: private";
  keepForViewer();
  return getHome();
}
