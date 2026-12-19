import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

export const url = () => process.env.TEST_SUPABASE_URL!;
const publishableKey = () => process.env.TEST_SUPABASE_PUBLISHABLE_KEY!;

export type Client = SupabaseClient<Database>;

const options = { auth: { persistSession: false, autoRefreshToken: false } };

/** A signed-out visitor using the public key, like a browser would. */
export function anonClient(): Client {
  return createClient<Database>(url(), publishableKey(), options);
}

/** Admin client: only used to set up fixtures (create confirmed users). */
export function adminClient(): Client {
  return createClient<Database>(url(), process.env.TEST_SUPABASE_SECRET_KEY!, options);
}

export function uniqueEmail(label: string) {
  return `${label}-${randomUUID().slice(0, 8)}@keepsake.test`;
}

export const PASSWORD = "salted42butter";

/** Creates a confirmed user and returns a client signed in as them. */
export async function signedInUser(label: string) {
  const email = uniqueEmail(label);
  const { data, error } = await adminClient().auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  });
  if (error || !data.user) throw error ?? new Error("createUser failed");

  const client = anonClient();
  const { error: signInError } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (signInError) throw signInError;
  return { client, id: data.user.id, email };
}

export async function deleteUser(id: string) {
  await adminClient().auth.admin.deleteUser(id);
}

export function uniqueUsername(prefix: string) {
  return `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 8)}`;
}

interface MailpitMessage {
  ID: string;
  Subject: string;
}

/** Waits for the newest email to an address in the local mail catcher. */
export async function latestEmail(to: string, subject: RegExp) {
  const base = process.env.TEST_MAILPIT_URL!;
  for (let attempt = 0; attempt < 40; attempt++) {
    const response = await fetch(
      `${base}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`,
    );
    const { messages = [] } = (await response.json()) as { messages?: MailpitMessage[] };
    const match = messages.find((message) => subject.test(message.Subject));
    if (match) {
      const detail = await fetch(`${base}/api/v1/message/${match.ID}`);
      const body = (await detail.json()) as { HTML: string; Subject: string };
      return body;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No email matching ${subject} arrived for ${to}`);
}

/** Pulls the first link to the app's confirm route out of an email. */
export function confirmLink(html: string) {
  const match = html.match(/href="([^"]*\/auth\/confirm\?[^"]+)"/);
  if (!match) throw new Error("No confirmation link in email");
  return new URL(match[1].replace(/&amp;/g, "&"));
}
