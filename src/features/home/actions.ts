"use server";

import { cookies } from "next/headers";
import { STARTED_COOKIE } from "./get-started";

const A_YEAR = 60 * 60 * 24 * 365;

/** Puts the first steps on Home away for good. Setting a cookie renders the page again. */
export async function hideGetStarted() {
  const store = await cookies();
  store.set(STARTED_COOKIE, "1", {
    path: "/",
    maxAge: A_YEAR,
    sameSite: "lax",
    httpOnly: true,
  });
}
