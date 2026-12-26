import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { textLinkClasses } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { APP_NAME } from "@/config/name";
import { AuthShell } from "@/features/auth/components/auth-shell";
import { LoginForm } from "@/features/auth/components/login-form";
import { NoAccount } from "@/features/auth/one-account";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage() {
  return (
    <AuthShell
      title="Welcome back"
      description="Log in to everything you've saved."
      footer={
        <>
          New to {APP_NAME}?{" "}
          <Link href="/signup" className={textLinkClasses}>
            Create an account
          </Link>
        </>
      }
    >
      {/* The form reads ?next, ?error and ?notice from the URL. */}
      <Suspense fallback={<FormSkeleton />}>
        <LoginForm />
      </Suspense>
      <NoAccount />
    </AuthShell>
  );
}

function FormSkeleton() {
  return (
    <div className="grid gap-5" aria-hidden>
      <Skeleton className="h-[4.125rem] rounded-control" />
      <Skeleton className="h-[5.875rem] rounded-control" />
      <Skeleton className="h-11 rounded-control" />
    </div>
  );
}
