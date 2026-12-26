"use client";

import { ChevronDown } from "lucide-react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu } from "@/components/ui/menu";

/** Sort options that live in the address, so a sorted list can be shared. */
export function SortControl({
  label,
  options,
  value,
}: {
  label: string;
  options: { value: string; label: string; href: string }[];
  value: string;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  // Changes at once, without waiting for the results.
  const [shown, setShown] = useOptimistic(value);
  return (
    <DropdownMenu
      label={label}
      items={options.map((option) => ({
        label: option.label,
        checked: option.value === shown,
        onSelect: () => {
          if (option.value === value) return;
          startTransition(() => {
            setShown(option.value);
            router.replace(option.href as Route, { scroll: false });
          });
        },
      }))}
      renderTrigger={(props) => (
        <Button {...props} variant="ghost" size="sm" className="px-2.5">
          <span className="sr-only">{label}: </span>
          {options.find((option) => option.value === shown)?.label}
          <ChevronDown aria-hidden />
        </Button>
      )}
    />
  );
}
