"use client";

import { Bookmark, Globe, LibraryBig, Lock, UserRound, Users } from "lucide-react";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { APP_NAME } from "@/config/name";
import {
  completeOnboarding,
  saveOnboardingStep,
  type OnboardingInput,
} from "@/features/profile/actions";
import { ImageUploader } from "@/features/profile/components/image-uploader";
import { InterestPicker } from "@/features/profile/components/interest-picker";
import { UsernameField } from "@/features/profile/components/username-field";
import { getInterest, type InterestId } from "@/features/profile/interests";
import {
  BIO_MAX,
  DISPLAY_NAME_MAX,
  displayNameSchema,
  normalizeUsername,
  usernameSchema,
} from "@/features/profile/schema";
import { hasPlaceholderName, hasPlaceholderUsername, type Viewer } from "@/features/profile/types";
import { callAction } from "@/lib/call-action";
import { cn } from "@/lib/utils";

/** Step ids in order. Their index is what's stored in `profiles.onboarding_step`. */
const steps = [
  "welcome",
  "username",
  "name",
  "photo",
  "bio",
  "interests",
  "privacy",
  "done",
] as const;
type StepId = (typeof steps)[number];

const optionalSteps = new Set<StepId>(["photo", "bio", "interests"]);

export function OnboardingFlow({
  viewer,
  next,
}: {
  viewer: Viewer;
  /** Where to go when it's done. */
  next?: string;
}) {
  const [step, setStep] = useState(() => Math.min(Math.max(viewer.onboardingStep, 0), 7));
  const [username, setUsername] = useState(hasPlaceholderUsername(viewer) ? "" : viewer.username);
  const [usernameAvailable, setUsernameAvailable] = useState(false);
  const [displayName, setDisplayName] = useState(
    hasPlaceholderName(viewer) ? "" : viewer.displayName,
  );
  const [avatarUrl, setAvatarUrl] = useState(viewer.avatarUrl);
  const [bio, setBio] = useState(viewer.bio ?? "");
  const [interests, setInterests] = useState<InterestId[]>(viewer.interests);
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const id = steps[step];
  const savedUsername = hasPlaceholderUsername(viewer) ? undefined : viewer.username;

  /** Saves the answer for this step (if any) and moves forward. */
  const advance = (input: OnboardingInput = { field: "none" }) => {
    setError(null);
    startTransition(async () => {
      if (id === "done") {
        const result = await callAction(() => completeOnboarding(next));
        // On success the action redirects into the app.
        if (result && !result.ok) {
          setError({ message: result.error, field: result.field });
          if (result.field === "username") setStep(1);
          if (result.field === "displayName") setStep(2);
        }
        return;
      }
      const result = await callAction(() => saveOnboardingStep(input, step + 1));
      if (!result.ok) {
        setError({ message: result.error, field: result.field });
        return;
      }
      setStep(step + 1);
    });
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    switch (id) {
      case "username": {
        const parsed = usernameSchema.safeParse(username);
        if (!parsed.success) {
          setError({ message: parsed.error.issues[0]?.message ?? "Choose a username." });
          return;
        }
        return advance({ field: "username", value: parsed.data });
      }
      case "name": {
        const parsed = displayNameSchema.safeParse(displayName);
        if (!parsed.success) {
          setError({ message: parsed.error.issues[0]?.message ?? "Enter your name." });
          return;
        }
        return advance({ field: "displayName", value: parsed.data });
      }
      case "bio":
        return advance({ field: "bio", value: bio });
      case "interests":
        return advance({ field: "interests", value: interests });
      default:
        return advance();
    }
  };

  const skip = () => {
    setError(null);
    startTransition(async () => {
      const result = await callAction(() => saveOnboardingStep({ field: "none" }, step + 1));
      if (result.ok) setStep(step + 1);
      else setError({ message: result.error });
    });
  };

  const continueDisabled =
    pending ||
    (id === "username" && (!usernameAvailable || !usernameSchema.safeParse(username).success)) ||
    (id === "name" && displayName.trim().length === 0);

  const previewName = displayName.trim() || viewer.displayName;

  const content: Record<StepId, { title: ReactNode; body: ReactNode; description?: ReactNode }> = {
    welcome: {
      title: `Welcome to ${APP_NAME}`,
      description:
        "One place for what you find on the internet and what you love outside it. Setting up your profile takes about a minute.",
      body: (
        <ul className="grid gap-5">
          <Point icon={Bookmark} title="Save anything">
            Paste a link to a video, an article, a project or a post, and see what&apos;s in it.
          </Point>
          <Point icon={LibraryBig} title="Keep track of what you love">
            Find movies, shows, books, games, places and recipes by name. Rate and review them.
          </Point>
          <Point icon={Users} title="Share when you want to">
            Turn a review into a post, and find out what others loved.
          </Point>
        </ul>
      ),
    },
    username: {
      title: "Choose a username",
      description: `It's your public address on ${APP_NAME}. You can change it later.`,
      body: (
        <UsernameField
          value={username}
          onChange={(value) => {
            setUsername(value);
            if (error?.field === "username") setError(null);
          }}
          initialValue={savedUsername}
          refused={
            error?.field === "username" ? { name: username, message: error.message } : undefined
          }
          onAvailabilityChange={setUsernameAvailable}
          autoFocus
        />
      ),
    },
    name: {
      title: "What should we call you?",
      description: "Your display name appears on your profile and anything you share.",
      body: (
        <Field label="Display name">
          {(props) => (
            <Input
              {...props}
              name="displayName"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              maxLength={DISPLAY_NAME_MAX}
              autoComplete="name"
              placeholder="Your name"
              autoFocus
              required
            />
          )}
        </Field>
      ),
    },
    photo: {
      title: "Add a profile picture",
      description: "Help friends recognize you. You can skip this and add one later.",
      body: (
        <ImageUploader
          kind="avatar"
          userId={viewer.id}
          name={previewName}
          initialUrl={avatarUrl}
          onChange={setAvatarUrl}
        />
      ),
    },
    bio: {
      title: "Say a little about yourself",
      description: "A line or two about what you love. Optional.",
      body: (
        <Field
          label="Bio"
          hint={bio.length > BIO_MAX * 0.8 ? `${BIO_MAX - bio.length} characters left` : undefined}
        >
          {(props) => (
            <Textarea
              {...props}
              name="bio"
              rows={4}
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              maxLength={BIO_MAX}
              placeholder="Collecting small restaurants, slow films and good paperbacks."
              autoFocus
            />
          )}
        </Field>
      ),
    },
    interests: {
      title: "What are you into?",
      description: "Pick a few. They appear on your profile and shape what you discover.",
      body: <InterestPicker value={interests} onChange={setInterests} legend="Your interests" />,
    },
    privacy: {
      title: "Private by default",
      description: `Here's how saving and sharing work on ${APP_NAME}.`,
      body: (
        <ul className="grid gap-5">
          <Point icon={Lock} title="What you keep is private">
            Everything you save and track is visible only to you. No one can browse it.
          </Point>
          <Point icon={Globe} title="Sharing is always your choice">
            Others see the posts you write and the collections you make, unless you choose Private.
            A private save never shows in one without asking you first.
          </Point>
          <Point icon={UserRound} title="Your profile is public">
            Your name, username, photo, bio and interests are visible to others. Your email address
            never is.
          </Point>
        </ul>
      ),
    },
    done: {
      title: "You're all set",
      description: "Here's how your profile looks. You can edit it any time.",
      body: (
        <div className="flex items-start gap-4 rounded-card border border-line bg-surface p-5">
          <Avatar name={previewName} src={avatarUrl} size="lg" />
          <div className="min-w-0">
            <p className="text-display-sm break-words text-ink">{previewName}</p>
            <p className="text-sm text-ink-muted">
              @{normalizeUsername(username) || viewer.username}
            </p>
            {bio.trim() ? (
              <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-ink">
                {bio.trim()}
              </p>
            ) : null}
            {interests.length > 0 ? (
              <p className="mt-2 text-[0.8125rem] leading-relaxed text-ink-muted">
                {interests
                  .map((interestId) => getInterest(interestId)?.label)
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            ) : null}
          </div>
        </div>
      ),
    },
  };

  const { title, description, body } = content[id];
  const progressSteps = steps.length - 2; // welcome and done aren't counted
  const progress = Math.min(Math.max(step, 0), progressSteps);

  return (
    <div className="w-full max-w-lg">
      {id !== "welcome" && id !== "done" ? (
        <div className="mb-8 flex items-center gap-4">
          <div
            role="progressbar"
            aria-label="Profile setup progress"
            aria-valuemin={0}
            aria-valuemax={progressSteps}
            aria-valuenow={progress}
            aria-valuetext={`Step ${progress} of ${progressSteps}`}
            className="flex flex-1 gap-1"
          >
            {Array.from({ length: progressSteps }, (_, index) => (
              <span
                key={index}
                className={cn(
                  "h-0.5 flex-1 rounded-full transition-colors duration-300",
                  index < progress ? "bg-ink" : "bg-line",
                )}
              />
            ))}
          </div>
          <span aria-hidden className="text-[0.8125rem] text-ink-muted tabular-nums">
            {progress} of {progressSteps}
          </span>
        </div>
      ) : null}

      <form key={id} onSubmit={onSubmit} className="animate-fade-in" noValidate>
        <h1 className="text-display-md text-balance">{title}</h1>
        {description ? (
          <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-pretty text-ink-muted">
            {description}
          </p>
        ) : null}

        <div className="mt-8">{body}</div>

        {error && error.field !== "username" ? (
          <Notice tone="error" className="mt-5">
            {error.message}
          </Notice>
        ) : null}

        <div className="mt-9 flex flex-wrap items-center gap-2">
          {step > 0 && id !== "done" ? (
            <Button
              variant="ghost"
              className="-ml-4"
              onClick={() => {
                setError(null);
                setStep(step - 1);
              }}
              disabled={pending}
            >
              Back
            </Button>
          ) : null}
          <div className="ml-auto flex items-center gap-2">
            {optionalSteps.has(id) ? (
              <Button variant="ghost" onClick={skip} disabled={pending}>
                Skip for now
              </Button>
            ) : null}
            <Button type="submit" disabled={continueDisabled}>
              {pending
                ? "One moment…"
                : id === "welcome"
                  ? "Set up my profile"
                  : id === "done"
                    ? `Open ${APP_NAME}`
                    : "Continue"}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}

function Point({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Lock;
  title: string;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-3.5">
      <Icon className="mt-0.5 size-4.5 shrink-0 text-ink-muted" strokeWidth={1.75} aria-hidden />
      <div>
        <p className="text-sm font-medium text-ink">{title}</p>
        <p className="mt-0.5 text-sm leading-relaxed text-pretty text-ink-muted">{children}</p>
      </div>
    </li>
  );
}
