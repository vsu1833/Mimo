import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClasses } from "@/components/ui/button";
import { getSessionUser } from "@/features/profile/data";

async function AuthNavLinks() {
  const user = await getSessionUser();
  if (user) {
    return (
      <Link href="/home" className={buttonClasses({ size: "sm" })}>
        Open Keepsake
        <ArrowRight aria-hidden />
      </Link>
    );
  }
  return (
    <>
      <Link href="/login" className={buttonClasses({ variant: "ghost", size: "sm" })}>
        Log in
      </Link>
      <Link href="/signup" className={buttonClasses({ size: "sm" })}>
        Sign up
      </Link>
    </>
  );
}

/** Header actions that depend on whether the visitor is signed in. */
export function AuthNav() {
  return (
    <div className="flex items-center gap-1.5">
      <Suspense fallback={<span className="h-9 w-36" aria-hidden />}>
        <AuthNavLinks />
      </Suspense>
    </div>
  );
}
