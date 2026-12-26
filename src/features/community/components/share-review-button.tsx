"use client";

import { PenLine } from "lucide-react";
import { useRouter } from "next/navigation";
import { useSaveDialog } from "@/components/shell/save-dialog";
import { Button, type ButtonVariant } from "@/components/ui/button";
import { OWN_POSTS_PATH } from "../paths";

/** Look something up, say what you think of it, and share that. Then it's shown among your posts. */
export function ShareReviewButton({ variant = "secondary" }: { variant?: ButtonVariant }) {
  const openSave = useSaveDialog();
  const router = useRouter();
  return (
    <Button
      variant={variant}
      onClick={() =>
        openSave({ find: "all", review: true }, ({ post }) => {
          if (post) router.push(OWN_POSTS_PATH);
        })
      }
    >
      <PenLine aria-hidden />
      Share a review
    </Button>
  );
}
