import type { Metadata } from "next";
import Link from "next/link";
import { textLinkClasses } from "@/components/ui/button";
import { AuthShell } from "@/features/auth/components/auth-shell";
import { SignUpForm } from "@/features/auth/components/signup-form";

export const metadata: Metadata = { title: "Create your account" };

export default function SignUpPage() {
  return (
    <AuthShell
      title="Create your account"
      description="One free place for every recipe, place, film, book and idea you want to keep."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className={textLinkClasses}>
            Log in
          </Link>
        </>
      }
    >
      <SignUpForm />
    </AuthShell>
  );
}
