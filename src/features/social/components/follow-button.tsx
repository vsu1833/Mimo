"use client";

import { usePreviewNotice } from "@/components/feedback/use-preview-notice";
import { Button, type ButtonSize } from "@/components/ui/button";

export function FollowButton({ name, size = "sm" }: { name: string; size?: ButtonSize }) {
  const notify = usePreviewNotice();
  return (
    <Button
      size={size}
      variant="secondary"
      aria-label={`Follow ${name}`}
      onClick={() => notify("Following")}
    >
      Follow
    </Button>
  );
}
