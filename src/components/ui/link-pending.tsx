"use client";

import { useLinkStatus } from "next/link";

/**
 * Inside a link: marks it while its page is on the way, so that a tab or chip
 * can look chosen from the moment it's clicked (`has-data-pending:…`).
 */
export function LinkPending() {
  const { pending } = useLinkStatus();
  return pending ? <span hidden data-pending="" /> : null;
}
