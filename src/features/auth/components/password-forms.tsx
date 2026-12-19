"use client";

import { ArrowRight, MailCheck } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { requestPasswordReset, updatePassword } from "../actions";
import { PASSWORD_MIN } from "../schemas";
import { initialAuthState } from "../types";
import { FormAlert, PasswordInput, SubmitButton } from "./form-parts";

export function ForgotPasswordForm() {
  const [state, action] = useActionState(requestPasswordReset, initialAuthState);

  if (state.status === "success") {
    return (
      <div className="grid animate-fade-in gap-5">
        <div className="flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent">
          <MailCheck className="size-6" aria-hidden />
        </div>
        <FormAlert tone="success">{state.message}</FormAlert>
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
  const [state, action] = useActionState(updatePassword, initialAuthState);

  if (state.status === "success") {
    return (
      <div className="grid animate-fade-in gap-5">
        <FormAlert tone="success">{state.message}</FormAlert>
        <Link href="/home" className={buttonClasses({ size: "lg", className: "w-full" })}>
          Continue to Keepsake
          <ArrowRight aria-hidden />
        </Link>
      </div>
    );
  }

  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const message = state.status === "error" ? state.message : undefined;

  return (
    <form action={action} className="grid gap-5" noValidate>
      {message ? <FormAlert tone="error">{message}</FormAlert> : null}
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
