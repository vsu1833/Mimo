"use client";

import { useOptimistic, useState, useTransition } from "react";
import { SettingRows } from "@/components/layout/form-section";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { unreachable } from "@/lib/call-action";
import { setPreference } from "../actions";
import type { Preferences } from "../types";

function PreferenceSwitch({
  name,
  label,
  description,
  initial,
}: {
  name: keyof Preferences;
  label: string;
  description: string;
  initial: boolean;
}) {
  const toast = useToast();
  const [saved, setSaved] = useState(initial);
  const [on, setOn] = useOptimistic(saved);
  const [pending, startTransition] = useTransition();

  const toggle = () =>
    startTransition(async () => {
      const next = !on;
      setOn(next);
      const result = await setPreference(name, next).catch(unreachable);
      if (result.ok) startTransition(() => setSaved(next));
      else toast({ title: "Not saved", description: result.error, tone: "error" });
    });

  return (
    <div className="flex items-start justify-between gap-6">
      <div className="min-w-0">
        <p id={`pref-${name}`} className="text-sm font-medium text-ink">
          {label}
        </p>
        <p id={`pref-${name}-hint`} className="mt-0.5 text-sm leading-relaxed text-ink-muted">
          {description}
        </p>
      </div>
      <Switch
        checked={on}
        aria-labelledby={`pref-${name}`}
        aria-describedby={`pref-${name}-hint`}
        aria-busy={pending || undefined}
        disabled={pending}
        onClick={toggle}
        className="mt-0.5"
      />
    </div>
  );
}

export function NotificationSwitches({ preferences }: { preferences: Preferences }) {
  return (
    <SettingRows>
      <PreferenceSwitch
        name="notifyFollowers"
        label="New followers"
        description="When someone starts following you."
        initial={preferences.notifyFollowers}
      />
      <PreferenceSwitch
        name="notifyLikes"
        label="Likes"
        description="When someone likes a post of yours."
        initial={preferences.notifyLikes}
      />
      <PreferenceSwitch
        name="notifyComments"
        label="Comments"
        description="When someone comments on your post, or on one you've commented on."
        initial={preferences.notifyComments}
      />
    </SettingRows>
  );
}

export function DiscoverySwitch({ preferences }: { preferences: Preferences }) {
  return (
    <SettingRows>
      <PreferenceSwitch
        name="suggestProfile"
        label="Suggest my profile to other people"
        description="Turn this off to stay out of People to discover. Your profile stays public, and people can still find you by name."
        initial={preferences.suggestProfile}
      />
    </SettingRows>
  );
}
