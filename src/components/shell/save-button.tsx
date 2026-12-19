"use client";

import { Plus } from "lucide-react";
import { Button, type ButtonSize, type ButtonVariant } from "@/components/ui/button";
import { useSaveDialog } from "./save-dialog";

/** Opens the global "Save anything" dialog from any page. */
export function SaveButton({
  label = "Save anything",
  variant = "accent",
  size = "md",
  className,
}: {
  label?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}) {
  const openSave = useSaveDialog();
  return (
    <Button variant={variant} size={size} onClick={openSave} className={className}>
      <Plus strokeWidth={2.25} aria-hidden />
      {label}
    </Button>
  );
}
