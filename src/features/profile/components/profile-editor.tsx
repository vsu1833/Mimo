"use client";

import { Plus, X } from "lucide-react";
import Link from "next/link";
import { useActionState, useId, useState } from "react";
import { EditorBar, SaveLabel } from "@/components/layout/editor-bar";
import { FormSection } from "@/components/layout/form-section";
import { BackLink, PageHeader } from "@/components/layout/page-header";
import { Button, IconButton, textLinkClasses } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { useToast } from "@/components/ui/toast";
import { callAction } from "@/lib/call-action";
import { useUnsavedWarning } from "@/lib/use-unsaved-warning";
import { updateProfile, type ProfileFormState } from "../actions";
import { BIO_MAX, DISPLAY_NAME_MAX, LOCATION_MAX, MAX_SOCIAL_LINKS, URL_MAX } from "../schema";
import type { Viewer } from "../types";
import { ImageUploader } from "./image-uploader";
import { InterestPicker } from "./interest-picker";
import { UsernameField } from "./username-field";

const initialState: ProfileFormState = { status: "idle" };

/**
 * Full profile editor. Images save immediately; every other field saves
 * together with "Save changes". Fields are controlled so nothing is lost when
 * the server reports an error.
 */
export function ProfileEditor({ viewer }: { viewer: Viewer }) {
  const toast = useToast();
  const formId = useId();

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
  /** The name that was sent last, which is the one the server's answer is about. */
  const [sentUsername, setSentUsername] = useState(saved.username);
  const [displayName, setDisplayName] = useState(saved.displayName);
  const [bio, setBio] = useState(saved.bio);
  const [location, setLocation] = useState(saved.location);
  const [website, setWebsite] = useState(saved.website);
  const [socialLinks, setSocialLinks] = useState<string[]>(saved.socialLinks);
  const [interests, setInterests] = useState(saved.interests);

  const current = { username, displayName, bio, location, website, socialLinks, interests };
  const dirty = JSON.stringify(current) !== JSON.stringify(saved);

  const [state, action, pending] = useActionState(
    async (previous: ProfileFormState, formData: FormData) => {
      const result = await callAction(() => updateProfile(previous, formData));
      setSentUsername(current.username);
      if ("ok" in result) return { status: "error" as const, message: result.error };
      if (result.status === "success") {
        // What was submitted is now the saved baseline (minus empty link rows).
        const links = current.socialLinks.filter(Boolean);
        setSaved({ ...current, socialLinks: links });
        setSocialLinks(links);
        toast({ title: result.message, tone: "success" });
      }
      return result;
    },
    initialState,
  );
  const idle = pending || !dirty;

  useUnsavedWarning(dirty);

  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const socialError = Object.entries(errors ?? {}).find(([key]) =>
    key.startsWith("socialLinks"),
  )?.[1];

  return (
    <>
      <EditorBar
        back={<BackLink href="/profile">Profile</BackLink>}
        status={dirty ? "Unsaved changes" : null}
      >
        <Button
          type="submit"
          form={formId}
          size="sm"
          variant={dirty ? "primary" : "secondary"}
          aria-disabled={idle}
        >
          <SaveLabel busy={pending} dirty={dirty} />
        </Button>
      </EditorBar>

      <div className="mx-auto max-w-5xl">
        <PageHeader
          title="Edit profile"
          description={
            <>
              Everything here is public. Your email and password are in{" "}
              <Link href="/settings" className={textLinkClasses}>
                Settings
              </Link>
              .
            </>
          }
          className="mt-6 md:mt-8"
        />
        <div className="mt-2">
          <FormSection id="photos" title="Photos" description="Saved as soon as you choose them.">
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
          </FormSection>

          <form
            id={formId}
            action={action}
            onSubmit={(event) => {
              if (idle) event.preventDefault();
            }}
            noValidate
            className="border-t border-line"
          >
            <FormSection id="about" title="About you">
              {state.status === "error" && state.message ? (
                <Notice tone="error">{state.message}</Notice>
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
                refused={
                  errors?.username ? { name: sentUsername, message: errors.username } : undefined
                }
              />
              <Field
                label="Bio"
                error={errors?.bio}
                hint={
                  bio.length > BIO_MAX - 60
                    ? `${bio.length} of ${BIO_MAX} characters`
                    : "A sentence or two about what you love."
                }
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
            </FormSection>

            <FormSection id="links" title="Links" description="Your website and social profiles.">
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
                    className="-ml-3 justify-self-start"
                    onClick={() => setSocialLinks((links) => [...links, ""])}
                  >
                    <Plus aria-hidden />
                    Add a link
                  </Button>
                ) : null}
              </fieldset>
            </FormSection>

            <FormSection
              id="interests"
              title="Interests"
              description="They help people with similar taste find you."
            >
              <InterestPicker value={interests} onChange={setInterests} legend="Interests" />
              {errors?.interests ? <p className="text-xs text-danger">{errors.interests}</p> : null}
            </FormSection>
          </form>
        </div>
      </div>
    </>
  );
}
