import Link from "next/link";
import { Suspense } from "react";
import { buttonClasses } from "@/components/ui/button";
import { APP_NAME } from "@/config/name";
import { getSessionUser } from "@/features/profile/data";
import { LogInLink } from "./log-in-link";

async function AuthNavLinks() {
  const user = await getSessionUser();
  if (user) {
    return (
      <Link href="/home" className={buttonClasses({ size: "sm" })}>
        Open {APP_NAME}
      </Link>
    );
  }
  return (
    <>
      <LogInLink />
      <Link href="/signup" className={buttonClasses({ size: "sm" })}>
        Sign up
      </Link>
    </>
  );
}

/** Header actions that depend on whether the visitor is signed in. */
export function AuthNav() {
  return (
    <div className="flex items-center gap-1 sm:gap-1.5">
      <Suspense fallback={<span className="h-9 w-32" aria-hidden />}>
        <AuthNavLinks />
      </Suspense>
    </div>
  );
}
