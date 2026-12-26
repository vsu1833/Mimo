"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { textLinkClasses } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { resendVerification, signIn } from "../actions";
import { loginErrors, loginNotices } from "../errors";
import { safeNextPath } from "../routes";
import { PasswordInput, SubmitButton } from "./form-parts";
import { GoogleSignIn } from "./google-button";
import { useAuthAction } from "./use-auth-action";

function pick<T extends Record<string, string>>(map: T, key: string | null) {
  return key && Object.hasOwn(map, key) ? map[key as keyof T] : undefined;
}

export function LoginForm() {
  const searchParams = useSearchParams();
  const next = safeNextPath(searchParams.get("next"), "");
  const linkError = pick(loginErrors, searchParams.get("error"));
  const notice = pick(loginNotices, searchParams.get("notice"));

  const [state, action] = useAuthAction(signIn);
  const errors = state.status === "error" ? state.fieldErrors : undefined;
  const message = state.status === "error" ? state.message : undefined;
  const email = state.status !== "idle" ? state.email : undefined;
  // Show the query-string message only until the first submission.
  const banner = state.status === "idle" ? (linkError ?? notice) : undefined;

  return (
    <div className="grid gap-6">
      {banner ? <Notice tone={linkError ? "error" : "info"}>{banner}</Notice> : null}

      <GoogleSignIn next={next || undefined} />

      {/* Outside the login form: it may contain its own (resend) form. */}
      {message ? (
        <Notice tone="error">
          {message}
          {state.status === "error" && state.unconfirmed && state.email ? (
            <ResendVerification email={state.email} />
          ) : null}
        </Notice>
      ) : null}

      <form action={action} className="grid gap-5" noValidate>
        {next ? <input type="hidden" name="next" value={next} /> : null}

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

        <div className="grid gap-1.5">
          <Field label="Password" error={errors?.password}>
            {(props) => (
              <PasswordInput {...props} name="password" autoComplete="current-password" required />
            )}
          </Field>
          <Link
            href="/forgot-password"
            className="justify-self-end text-[0.8125rem] text-ink-muted underline-offset-4 transition-colors hover:text-ink hover:underline"
          >
            Forgot password?
          </Link>
        </div>

        <SubmitButton pendingLabel="Logging in…">Log in</SubmitButton>
      </form>
    </div>
  );
}

/** Inline "send the link again" for accounts that haven't confirmed their email. */
export function ResendVerification({ email }: { email: string }) {
  const [state, action] = useAuthAction(resendVerification);
  if (state.status === "success") {
    return <p className="mt-2 font-medium">{state.message}</p>;
  }
  return (
    <form action={action} className="mt-2">
      <input type="hidden" name="email" value={email} />
      {state.status === "error" ? <p className="mb-1">{state.message}</p> : null}
      <button type="submit" className={textLinkClasses}>
        Send a new confirmation link
      </button>
    </form>
  );
}
