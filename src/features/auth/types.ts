import type { FieldErrors } from "./schemas";

/** State returned by auth Server Actions to `useActionState`. */
export type AuthFormState =
  | { status: "idle" }
  | {
      status: "error";
      message?: string;
      fieldErrors?: FieldErrors;
      /** Echoed back so the form keeps what the person typed (never the password). */
      email?: string;
      /** Login only: the account exists but the email isn't confirmed yet. */
      unconfirmed?: boolean;
    }
  | { status: "success"; message: string; email?: string };

export const initialAuthState: AuthFormState = { status: "idle" };
