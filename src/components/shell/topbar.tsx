"use client";

import { Plus } from "lucide-react";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { isEditorPath, saveStartOn } from "./navigation";
import { useSaveDialog } from "./save-dialog";
import { SearchBox } from "./search";
import { useAddress } from "./use-address";

/** From tablets up: search, and the one Save button. */
export function Topbar() {
  return (
    <header className="sticky top-0 z-20 hidden h-topbar border-b border-line bg-canvas md:block">
      {/* As wide as the page below, so the two line up on any screen. */}
      <div className="mx-auto flex h-full max-w-content items-center justify-between gap-3 px-5">
        <SearchBox className="w-full max-w-lg" />
        <Suspense fallback={<SaveButton />}>
          <CurrentSaveButton />
        </Suspense>
      </div>
    </header>
  );
}

/** Steps back while something is being edited: saving that comes first. */
function CurrentSaveButton() {
  return <SaveButton pathname={useAddress()} />;
}

function SaveButton({ pathname = "" }: { pathname?: string }) {
  const openSave = useSaveDialog();
  const quiet = isEditorPath(pathname);
  return (
    <Button
      onClick={() => openSave(saveStartOn(pathname))}
      variant={quiet ? "secondary" : "primary"}
    >
      <Plus strokeWidth={2.25} aria-hidden />
      Save
    </Button>
  );
}
