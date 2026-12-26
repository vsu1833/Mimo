"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Field, Select } from "@/components/ui/input";
import { REPORT_REASONS, TARGET_TYPES, targetNames } from "@/features/safety/types";
import { cn } from "@/lib/utils";
import {
  parseQueueFilters,
  QUEUE_SORTS,
  queueHref,
  queueSortLabel,
  STATUS_FILTERS,
  statusFilterLabel,
  type QueueFilters,
} from "../types";

/** Which reports are listed. Choosing something shows it right away. */
export function ReportFilters({ filters }: { filters: QueueFilters }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const fields = [
    {
      name: "status",
      label: "Status",
      options: STATUS_FILTERS.map((value) => ({ value, label: statusFilterLabel[value] })),
    },
    {
      name: "reason",
      label: "Reason",
      options: [
        { value: "", label: "Any" },
        ...REPORT_REASONS.map(({ id, label }) => ({ value: id, label })),
      ],
    },
    {
      name: "type",
      label: "About",
      options: [
        { value: "", label: "Anything" },
        ...TARGET_TYPES.map((value) => ({
          value,
          label: targetNames[value][0].toUpperCase() + targetNames[value].slice(1),
        })),
      ],
    },
    {
      name: "sort",
      label: "Sort",
      options: QUEUE_SORTS.map((value) => ({ value, label: queueSortLabel[value] })),
    },
  ] as const;

  return (
    <div
      aria-busy={pending}
      className={cn(
        "grid grid-cols-2 gap-3 transition-opacity sm:grid-cols-4",
        pending && "opacity-60",
      )}
    >
      {fields.map(({ name, label, options }) => (
        <Field key={name} label={label}>
          {(props) => (
            <Select
              {...props}
              // Follows the address, also after going back.
              key={filters[name] ?? ""}
              defaultValue={filters[name] ?? ""}
              onChange={(event) => {
                const next = parseQueueFilters({
                  ...filters,
                  page: undefined,
                  [name]: event.target.value,
                } as Record<string, string | undefined>);
                startTransition(() => router.push(queueHref(next) as Route, { scroll: false }));
              }}
            >
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      ))}
    </div>
  );
}
