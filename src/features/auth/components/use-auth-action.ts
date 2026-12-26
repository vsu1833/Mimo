import { useActionState } from "react";
import { callAction } from "@/lib/call-action";
import { initialAuthState, type AuthFormState } from "../types";

/**
 * `useActionState` for the sign-in forms. When the action can't be reached,
 * the form says so and keeps the address that was typed, rather than the whole
 * page being replaced by the error screen.
 */
export function useAuthAction(
  action: (previous: AuthFormState, formData: FormData) => Promise<AuthFormState>,
) {
  return useActionState(
    async (previous: AuthFormState, formData: FormData): Promise<AuthFormState> => {
      const result = await callAction(() => action(previous, formData));
      if (!("ok" in result)) return result;
      const email = formData.get("email");
      return {
        status: "error",
        message: result.error,
        email: typeof email === "string" ? email : undefined,
      };
    },
    initialAuthState,
  );
}
