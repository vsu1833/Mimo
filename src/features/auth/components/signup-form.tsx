"use client";

import { MailCheck } from "lucide-react";
import { useActionState } from "react";
import { Field, Input } from "@/components/ui/input";
import { signUp } from "../actions";
import { PASSWORD_MIN } from "../schemas";
import { initialAuthState } from "../types";
import { FormAlert, PasswordInput, SubmitButton } from "./form-parts";
import { GoogleSignIn } from "./google-button";
import { ResendVerification } from "./login-form";

export function SignUpForm() {
  const [state, action] = useActionState(signUp, initialAuthState);

  if (state.status === "success" && state.email) {
    return <CheckYourInbox email={state.email} />;
  }

  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const message = state.status === "error" ? state.message : undefined;
  const email = state.status === "error" ? state.email : undefined;

  return (
    <div className="grid gap-6">
      <GoogleSignIn next="/onboarding" />

      <form action={action} className="grid gap-5" noValidate>
        {message ? <FormAlert tone="error">{message}</FormAlert> : null}

        <Field label="Email" error={errors?.email}>
          {(props) => (
            <Input
              {...props}
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              spellCheck={false}
              required
              defaultValue={email}
              key={email}
              autoFocus
            />
          )}
        </Field>

        <Field
          label="Password"
          error={errors?.password}
          hint={`At least ${PASSWORD_MIN} characters, with letters and numbers.`}
        >
          {(props) => (
            <PasswordInput
              {...props}
              name="password"
              autoComplete="new-password"
              minLength={PASSWORD_MIN}
              required
            />
          )}
        </Field>

        <SubmitButton variant="accent" pendingLabel="Creating account…">
          Create account
        </SubmitButton>

        <p className="text-xs leading-relaxed text-ink-subtle">
          Your email stays private. It&apos;s never shown on your profile or to other people.
        </p>
      </form>
    </div>
  );
}

function CheckYourInbox({ email }: { email: string }) {
  return (
    <div className="grid animate-fade-in gap-5">
      <div className="flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent">
        <MailCheck className="size-6" aria-hidden />
      </div>
      <div role="status">
        <h2 className="font-display text-display-sm">Check your inbox</h2>
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-ink-muted">
          We sent a confirmation link to <span className="font-medium text-ink">{email}</span>. Open
          it to finish creating your account. The link expires in an hour.
        </p>
      </div>
      <FormAlert tone="info">
        Can&apos;t find it? Check your spam folder.
        <ResendVerification email={email} />
      </FormAlert>
    </div>
  );
}
