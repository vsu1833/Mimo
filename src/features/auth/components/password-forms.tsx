"use client";

import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { APP_NAME } from "@/config/name";
import { requestPasswordReset, updatePassword } from "../actions";
import { PASSWORD_MIN } from "../schemas";
import { PasswordInput, SubmitButton } from "./form-parts";
import { useAuthAction } from "./use-auth-action";

export function ForgotPasswordForm() {
  const [state, action] = useAuthAction(requestPasswordReset);

  if (state.status === "success") {
    return (
      <div className="grid animate-fade-in gap-5">
        <Notice tone="success">{state.message}</Notice>
        <p className="text-sm leading-relaxed text-ink-muted">
          The link expires in an hour. Didn&apos;t get it? Check your spam folder or try again in a
          minute.
        </p>
      </div>
    );
  }

  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const message = state.status === "error" ? state.message : undefined;

  return (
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
            defaultValue={state.status === "error" ? state.email : undefined}
            autoFocus
          />
        )}
      </Field>
      <SubmitButton pendingLabel="Sending link…">Send reset link</SubmitButton>
    </form>
  );
}

export function UpdatePasswordForm() {
  const [state, action] = useAuthAction(updatePassword);

  if (state.status === "success") {
    return (
      <div className="grid animate-fade-in gap-5">
        <Notice tone="success">{state.message}</Notice>
        <Link href="/home" className={buttonClasses({ size: "lg", className: "w-full" })}>
          Continue to {APP_NAME}
        </Link>
      </div>
    );
  }

  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const message = state.status === "error" ? state.message : undefined;

  return (
    <form action={action} className="grid gap-5" noValidate>
      {message ? <Notice tone="error">{message}</Notice> : null}
      <Field
        label="New password"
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
            autoFocus
          />
        )}
      </Field>
      <Field label="Confirm new password" error={errors?.confirmPassword}>
        {(props) => (
          <PasswordInput {...props} name="confirmPassword" autoComplete="new-password" required />
        )}
      </Field>
      <SubmitButton pendingLabel="Saving…">Update password</SubmitButton>
    </form>
  );
}
