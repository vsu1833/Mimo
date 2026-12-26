"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { buttonClasses } from "@/components/ui/button";
import { LOGIN_PATH } from "../routes";
import { useSignInHref } from "../use-sign-in-href";

/** "Log in" in a public header: back to this page afterwards, or Home from the front page. */
export function LogInLink() {
  const back = useSignInHref();
  const href = usePathname() === "/" ? LOGIN_PATH : back;
  return (
    <Link href={href} className={buttonClasses({ variant: "ghost", size: "sm" })}>
      Log in
    </Link>
  );
}
