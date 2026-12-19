"use client";

import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Globe,
  LoaderCircle,
  Lock,
  Sparkles,
  UserRound,
} from "lucide-react";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { FormAlert } from "@/features/auth/components/form-parts";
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

export function OnboardingFlow({ viewer }: { viewer: Viewer }) {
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
        const result = await completeOnboarding();
        // On success the action redirects into the app.
        if (result && !result.ok) {
          setError({ message: result.error, field: result.field });
          if (result.field === "username") setStep(1);
          if (result.field === "displayName") setStep(2);
        }
        return;
      }
      const result = await saveOnboardingStep(input, step + 1);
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
      const result = await saveOnboardingStep({ field: "none" }, step + 1);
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
      title: (
        <>
          Welcome to <em className="text-accent">Keepsake</em>
        </>
      ),
      description:
        "One calm place for everything you want to remember: recipes, places, films, books, quotes and ideas. Let's set up your profile. It takes about a minute.",
      body: (
        <ul className="grid gap-3 sm:grid-cols-3">
          {[
            { icon: Bookmark, title: "Save anything", body: "From any app or website." },
            { icon: Sparkles, title: "Find it again", body: "Organized for you." },
            { icon: Globe, title: "Share the best", body: "Only what you choose." },
          ].map(({ icon: Icon, title, body }) => (
            <li key={title} className="rounded-card border border-line bg-surface p-4">
              <Icon className="size-5 text-accent" aria-hidden />
              <p className="mt-3 text-sm font-medium text-ink">{title}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{body}</p>
            </li>
          ))}
        </ul>
      ),
    },
    username: {
      title: "Choose a username",
      description: "It's your public address on Keepsake. You can change it later.",
      body: (
        <UsernameField
          value={username}
          onChange={(value) => {
            setUsername(value);
            if (error?.field === "username") setError(null);
          }}
          initialValue={savedUsername}
          serverError={error?.field === "username" ? error.message : undefined}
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
        <Field label="Bio" hint={`${bio.length}/${BIO_MAX}`}>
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
      description: "Here's how saving and sharing work on Keepsake.",
      body: (
        <ul className="grid gap-3">
          <PrivacyPoint icon={Lock} title="Your library is private">
            Everything you save is visible only to you. No one can browse your saves.
          </PrivacyPoint>
          <PrivacyPoint icon={Globe} title="Sharing is always your choice">
            Recommend something or make a collection public, and only that appears on your profile.
          </PrivacyPoint>
          <PrivacyPoint icon={UserRound} title="Your profile is public">
            Your name, username, photo, bio and interests are visible to others. Your email address
            never is.
          </PrivacyPoint>
        </ul>
      ),
    },
    done: {
      title: "You're all set",
      description: "Here's how your profile looks. You can edit it any time.",
      body: (
        <div className="flex items-start gap-4 rounded-card border border-line bg-surface p-5 shadow-1">
          <Avatar name={previewName} src={avatarUrl} size="lg" />
          <div className="min-w-0">
            <p className="font-display text-2xl leading-tight break-words">{previewName}</p>
            <p className="text-sm text-ink-muted">
              @{normalizeUsername(username) || viewer.username}
            </p>
            {bio.trim() ? (
              <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-ink">
                {bio.trim()}
              </p>
            ) : null}
            {interests.length > 0 ? (
              <p className="mt-3 flex flex-wrap gap-1.5">
                {interests.map((interestId) => (
                  <span
                    key={interestId}
                    className="rounded-full border border-line px-2.5 py-0.5 text-xs text-ink-muted"
                  >
                    {getInterest(interestId)?.label}
                  </span>
                ))}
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
    <div className="w-full max-w-xl">
      {id !== "welcome" && id !== "done" ? (
        <div className="mb-10 flex items-center gap-4">
          <div
            role="progressbar"
            aria-label="Profile setup progress"
            aria-valuemin={0}
            aria-valuemax={progressSteps}
            aria-valuenow={progress}
            aria-valuetext={`Step ${progress} of ${progressSteps}`}
            className="flex flex-1 gap-1.5"
          >
            {Array.from({ length: progressSteps }, (_, index) => (
              <span
                key={index}
                className={cn(
                  "h-1 flex-1 rounded-full transition-colors duration-300",
                  index < progress ? "bg-accent" : "bg-line",
                )}
              />
            ))}
          </div>
          <span className="text-xs text-ink-subtle tabular-nums">
            {progress} / {progressSteps}
          </span>
        </div>
      ) : null}

      <form key={id} onSubmit={onSubmit} className="animate-fade-in" noValidate>
        <h1 className="font-display text-display-md tracking-tight text-balance sm:text-display-lg">
          {title}
        </h1>
        {description ? (
          <p className="mt-3 text-[0.9375rem] leading-relaxed text-pretty text-ink-muted sm:text-base">
            {description}
          </p>
        ) : null}

        <div className="mt-8">{body}</div>

        {error && error.field !== "username" ? (
          <FormAlert tone="error" className="mt-5">
            {error.message}
          </FormAlert>
        ) : null}

        <div className="mt-10 flex flex-wrap items-center gap-3">
          {step > 0 && id !== "done" ? (
            <Button
              variant="ghost"
              onClick={() => {
                setError(null);
                setStep(step - 1);
              }}
              disabled={pending}
            >
              <ArrowLeft aria-hidden />
              Back
            </Button>
          ) : null}
          <div className="ml-auto flex items-center gap-2">
            {optionalSteps.has(id) ? (
              <Button variant="ghost" onClick={skip} disabled={pending}>
                Skip for now
              </Button>
            ) : null}
            <Button
              type="submit"
              variant={id === "done" || id === "welcome" ? "accent" : "primary"}
              size="lg"
              disabled={continueDisabled}
            >
              {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : null}
              {id === "welcome" ? "Let's go" : id === "done" ? "Enter Keepsake" : "Continue"}
              {!pending ? <ArrowRight aria-hidden /> : null}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}

function PrivacyPoint({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Lock;
  title: string;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-4 rounded-card border border-line bg-surface p-4">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
        <Icon className="size-[1.1rem]" aria-hidden />
      </span>
      <div>
        <p className="text-sm font-medium text-ink">{title}</p>
        <p className="mt-1 text-sm leading-relaxed text-ink-muted">{children}</p>
      </div>
    </li>
  );
}
