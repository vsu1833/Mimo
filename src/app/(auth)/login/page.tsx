import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { AuthShell } from "@/features/auth/components/auth-shell";
import { LoginForm } from "@/features/auth/components/login-form";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage() {
  return (
    <AuthShell
      title="Welcome back"
      description="Log in to your library of everything you've saved."
      footer={
        <>
          New to Keepsake?{" "}
          <Link href="/signup" className="font-medium text-ink underline-offset-4 hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      {/* The form reads ?next, ?error and ?notice from the URL. */}
      <Suspense fallback={<FormSkeleton />}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}

function FormSkeleton() {
  return (
    <div className="grid gap-5" aria-hidden>
      <Skeleton className="h-[4.25rem] rounded-control" />
      <Skeleton className="h-[4.25rem] rounded-control" />
      <Skeleton className="h-12 rounded-full" />
    </div>
  );
}
