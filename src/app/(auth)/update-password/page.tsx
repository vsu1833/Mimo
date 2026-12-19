import type { Metadata } from "next";
import { AuthShell } from "@/features/auth/components/auth-shell";
import { UpdatePasswordForm } from "@/features/auth/components/password-forms";

export const metadata: Metadata = { title: "Choose a new password" };

/** Reached from a password-reset email (or from profile settings). Requires a session. */
export default function UpdatePasswordPage() {
  return (
    <AuthShell
      title="Choose a new password"
      description="Pick something you don't use anywhere else."
    >
      <UpdatePasswordForm />
    </AuthShell>
  );
}
