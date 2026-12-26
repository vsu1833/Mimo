"use client";

import { CircleCheck, CircleX, LoaderCircle } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { controlClasses } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { USERNAME_MAX, normalizeUsername, usernameSchema } from "../schema";

type Availability =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "available" }
  | { state: "taken" }
  | { state: "invalid"; message: string }
  | { state: "unknown" };

/**
 * Username input with live format and availability feedback. The check is a
 * convenience: the unique index in the database is what guarantees uniqueness.
 */
export function UsernameField({
  value,
  onChange,
  initialValue,
  refused,
  autoFocus,
  onAvailabilityChange,
}: {
  value: string;
  onChange: (value: string) => void;
  /** The user's current username (always counts as available to them). */
  initialValue?: string;
  /** A name the server turned down when saving, and why. Says nothing about another one. */
  refused?: { name: string; message: string };
  autoFocus?: boolean;
  onAvailabilityChange?: (available: boolean) => void;
}) {
  const id = useId();
  const [checked, setChecked] = useState<{ name: string; result: Availability }>({
    name: "",
    result: { state: "idle" },
  });

  const normalized = normalizeUsername(value);
  const parsed = usernameSchema.safeParse(value);
  const isOwn = Boolean(initialValue) && normalized === initialValue;
  const serverError =
    refused && normalizeUsername(refused.name) === normalized ? refused.message : undefined;

  let availability: Availability;
  if (!normalized) availability = { state: "idle" };
  else if (!parsed.success)
    availability = { state: "invalid", message: parsed.error.issues[0]?.message ?? "" };
  else if (isOwn) availability = { state: "available" };
  else if (checked.name === normalized) availability = checked.result;
  else availability = { state: "checking" };

  useEffect(() => {
    if (!parsed.success || isOwn) return;
    const name = parsed.data;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      // Large, so it's only loaded once there's a name to ask about.
      const free = await import("@/lib/supabase/client")
        .then(({ createClient }) => createClient().rpc("username_available", { name }))
        .then(({ data, error }) => (error ? null : Boolean(data)))
        .catch(() => null);
      if (cancelled) return;
      setChecked({
        name,
        result:
          free === null ? { state: "unknown" } : free ? { state: "available" } : { state: "taken" },
      });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [parsed.success, parsed.data, isOwn]);

  const available = availability.state === "available";
  useEffect(() => {
    onAvailabilityChange?.(available);
  }, [available, onAvailabilityChange]);

  const message =
    serverError ??
    (availability.state === "invalid"
      ? availability.message
      : availability.state === "taken"
        ? "That username is already taken."
        : availability.state === "available" && !isOwn
          ? "That one's free."
          : availability.state === "unknown"
            ? "We couldn't check availability right now. You can still try."
            : "Letters, numbers and underscores. This is your public address.");
  const isError =
    Boolean(serverError) || availability.state === "invalid" || availability.state === "taken";

  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink">
        Username
      </label>
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-ink-subtle pointer-coarse:text-base">
          @
        </span>
        <input
          id={id}
          name="username"
          value={value}
          onChange={(event) => onChange(event.target.value.toLowerCase())}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={USERNAME_MAX + 1}
          required
          autoFocus={autoFocus}
          aria-invalid={isError || undefined}
          aria-describedby={`${id}-message`}
          className={cn(controlClasses, "h-10 pr-10 pl-8 pointer-coarse:h-11")}
        />
        <span className="absolute inset-y-0 right-3 flex items-center" aria-hidden>
          {availability.state === "checking" ? (
            <LoaderCircle className="size-4 animate-spin text-ink-subtle" />
          ) : availability.state === "available" ? (
            <CircleCheck className="size-4 text-success" />
          ) : isError ? (
            <CircleX className="size-4 text-danger" />
          ) : null}
        </span>
      </div>
      <p
        id={`${id}-message`}
        aria-live="polite"
        className={cn(
          "text-xs",
          isError ? "text-danger" : available && !isOwn ? "text-success" : "text-ink-muted",
        )}
      >
        {message}
      </p>
    </div>
  );
}
