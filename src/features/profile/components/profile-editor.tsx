"use client";

import { Check, LoaderCircle, Lock, Plus, X } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useState, type FormEvent } from "react";
import { useFormStatus } from "react-dom";
import { Button, IconButton, buttonClasses } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { FormAlert } from "@/features/auth/components/form-parts";
import { cn } from "@/lib/utils";
import { updateProfile, type ProfileFormState } from "../actions";
import { BIO_MAX, DISPLAY_NAME_MAX, LOCATION_MAX, MAX_SOCIAL_LINKS, URL_MAX } from "../schema";
import type { Viewer } from "../types";
import { ImageUploader } from "./image-uploader";
import { InterestPicker } from "./interest-picker";
import { UsernameField } from "./username-field";

const initialState: ProfileFormState = { status: "idle" };

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-6 border-t border-line py-8 first:border-t-0 first:pt-0 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-10">
      <div>
        <h2 className="font-display text-2xl leading-tight">{title}</h2>
        {description ? (
          <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{description}</p>
        ) : null}
      </div>
      <div className="grid min-w-0 gap-5">{children}</div>
    </section>
  );
}

function SaveButton({ dirty }: { dirty: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="accent" disabled={pending || !dirty}>
      {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Check aria-hidden />}
      {pending ? "Saving…" : "Save changes"}
    </Button>
  );
}

/**
 * Full profile editor. Images save immediately; every other field saves
 * together with "Save changes". Fields are controlled so nothing is lost when
 * the server reports an error.
 */
export function ProfileEditor({ viewer, email }: { viewer: Viewer; email: string | null }) {
  const toast = useToast();

  // The last saved values; "dirty" compares the form against them.
  const [saved, setSaved] = useState(() => ({
    username: viewer.username,
    displayName: viewer.displayName,
    bio: viewer.bio ?? "",
    location: viewer.location ?? "",
    website: viewer.website ?? "",
    socialLinks: viewer.socialLinks,
    interests: viewer.interests,
  }));
  const [username, setUsername] = useState(saved.username);
  const [displayName, setDisplayName] = useState(saved.displayName);
  const [bio, setBio] = useState(saved.bio);
  const [location, setLocation] = useState(saved.location);
  const [website, setWebsite] = useState(saved.website);
  const [socialLinks, setSocialLinks] = useState<string[]>(saved.socialLinks);
  const [interests, setInterests] = useState(saved.interests);

  const current = { username, displayName, bio, location, website, socialLinks, interests };
  const dirty = JSON.stringify(current) !== JSON.stringify(saved);

  const [state, action] = useActionState(async (previous: ProfileFormState, formData: FormData) => {
    const result = await updateProfile(previous, formData);
    if (result.status === "success") {
      // What was submitted is now the saved baseline (minus empty link rows).
      const links = current.socialLinks.filter(Boolean);
      setSaved({ ...current, socialLinks: links });
      setSocialLinks(links);
      toast({ title: result.message, tone: "success" });
    }
    return result;
  }, initialState);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const socialError = Object.entries(errors ?? {}).find(([key]) =>
    key.startsWith("socialLinks"),
  )?.[1];

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (!dirty) event.preventDefault();
  };

  return (
    <div>
      <Section
        title="Photos"
        description="Shown on your public profile. Changes save as soon as you upload."
      >
        <ImageUploader
          kind="avatar"
          userId={viewer.id}
          name={viewer.displayName}
          initialUrl={viewer.avatarUrl}
        />
        <ImageUploader
          kind="cover"
          userId={viewer.id}
          name={viewer.displayName}
          initialUrl={viewer.coverUrl}
        />
      </Section>

      <form action={action} onSubmit={onSubmit} noValidate>
        <Section
          title="About you"
          description="The basics people see when they visit your profile."
        >
          {state.status === "error" && state.message ? (
            <FormAlert tone="error">{state.message}</FormAlert>
          ) : null}
          <Field label="Display name" error={errors?.displayName}>
            {(props) => (
              <Input
                {...props}
                name="displayName"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                maxLength={DISPLAY_NAME_MAX}
                autoComplete="name"
                required
              />
            )}
          </Field>
          <UsernameField
            value={username}
            onChange={setUsername}
            initialValue={saved.username}
            serverError={errors?.username}
          />
          <Field
            label="Bio"
            error={errors?.bio}
            hint={`${bio.length}/${BIO_MAX} · A sentence or two about what you love.`}
          >
            {(props) => (
              <Textarea
                {...props}
                name="bio"
                rows={3}
                value={bio}
                onChange={(event) => setBio(event.target.value)}
                maxLength={BIO_MAX}
              />
            )}
          </Field>
          <Field label="Location (optional)" error={errors?.location}>
            {(props) => (
              <Input
                {...props}
                name="location"
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                maxLength={LOCATION_MAX}
                placeholder="City, country"
                autoComplete="address-level2"
              />
            )}
          </Field>
        </Section>

        <Section title="Links" description="Your website and social profiles (optional).">
          <Field label="Website" error={errors?.website}>
            {(props) => (
              <Input
                {...props}
                name="website"
                type="url"
                inputMode="url"
                value={website}
                onChange={(event) => setWebsite(event.target.value)}
                maxLength={URL_MAX}
                placeholder="yourwebsite.com"
              />
            )}
          </Field>
          <fieldset className="grid gap-2">
            <legend className="mb-1.5 text-sm font-medium text-ink">Social links</legend>
            {socialLinks.map((link, index) => (
              <div key={index} className="flex items-center gap-2">
                <Input
                  name="socialLinks"
                  type="url"
                  inputMode="url"
                  aria-label={`Social link ${index + 1}`}
                  value={link}
                  onChange={(event) =>
                    setSocialLinks((links) =>
                      links.map((value, i) => (i === index ? event.target.value : value)),
                    )
                  }
                  maxLength={URL_MAX}
                  placeholder="instagram.com/yourname"
                />
                <IconButton
                  label={`Remove social link ${index + 1}`}
                  variant="ghost"
                  onClick={() => setSocialLinks((links) => links.filter((_, i) => i !== index))}
                >
                  <X aria-hidden />
                </IconButton>
              </div>
            ))}
            {socialError ? <p className="text-xs text-danger">{socialError}</p> : null}
            {socialLinks.length < MAX_SOCIAL_LINKS ? (
              <Button
                variant="ghost"
                size="sm"
                className="justify-self-start"
                onClick={() => setSocialLinks((links) => [...links, ""])}
              >
                <Plus aria-hidden />
                Add a link
              </Button>
            ) : null}
          </fieldset>
        </Section>

        <Section title="Interests" description="Helps people with similar taste find you.">
          <InterestPicker value={interests} onChange={setInterests} legend="Interests" />
          {errors?.interests ? <p className="text-xs text-danger">{errors.interests}</p> : null}
        </Section>

        <div className="sticky bottom-[calc(var(--spacing-bottomnav)+env(safe-area-inset-bottom)+0.75rem)] z-10 mt-2 flex items-center justify-between gap-3 rounded-card border border-line bg-surface-raised/90 px-4 py-3 shadow-2 backdrop-blur-md md:bottom-4">
          <p className={cn("text-sm", dirty ? "text-ink" : "text-ink-muted")} aria-live="polite">
            {dirty ? "You have unsaved changes." : "All changes saved."}
          </p>
          <div className="flex items-center gap-2">
            <Link href="/profile" className={buttonClasses({ variant: "ghost" })}>
              {dirty ? "Cancel" : "Done"}
            </Link>
            <SaveButton dirty={dirty} />
          </div>
        </div>
      </form>

      <Section title="Account" description="Private. Never shown on your profile.">
        <div className="grid gap-1.5">
          <p className="text-sm font-medium text-ink">Email</p>
          <p className="flex items-center gap-2 text-[0.9375rem] text-ink-muted">
            <Lock className="size-3.5" aria-hidden />
            {email ?? "Not available"}
          </p>
        </div>
        <Link
          href="/update-password"
          className={buttonClasses({ variant: "secondary", className: "justify-self-start" })}
        >
          Change password
        </Link>
      </Section>
    </div>
  );
}
