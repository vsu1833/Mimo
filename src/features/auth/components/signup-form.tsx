"use client";

import { Field, Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { signUp } from "../actions";
import { PASSWORD_MIN } from "../schemas";
import { PasswordInput, SubmitButton } from "./form-parts";
import { GoogleSignIn } from "./google-button";
import { ResendVerification } from "./login-form";
import { useAuthAction } from "./use-auth-action";

export function SignUpForm() {
  const [state, action] = useAuthAction(signUp);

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
        {message ? <Notice tone="error">{message}</Notice> : null}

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

        <SubmitButton pendingLabel="Creating your account…">Create account</SubmitButton>

        <p className="text-[0.8125rem] leading-relaxed text-ink-muted">
          Your email stays private. It&apos;s never shown on your profile or to other people.
        </p>
      </form>
    </div>
  );
}

function CheckYourInbox({ email }: { email: string }) {
  return (
    <div className="grid animate-fade-in gap-5">
      <div role="status">
        <h2 className="text-display-sm">Check your inbox</h2>
        <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-ink-muted">
          We sent a confirmation link to <span className="font-medium text-ink">{email}</span>. Open
          it to finish creating your account. The link expires in an hour.
        </p>
      </div>
      <Notice tone="info">
        Can&apos;t find it? Check your spam folder.
        <ResendVerification email={email} />
      </Notice>
    </div>
  );
}
