import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { deflateSync } from "node:zlib";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { AiProvider, AnalysisInput } from "@/features/enrichment/ai/provider";
import type { Analysis } from "@/features/enrichment/ai/schema";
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
  const { error: signInError } = await client.auth.signInWithPassword({
    email,
    password: PASSWORD,
  });
  if (signInError) throw signInError;
  return { client, id: data.user.id, email };
}

/**
 * Deletes a test user and everything of theirs. Deleting two people whose
 * content is linked at the same moment can deadlock, which Postgres resolves
 * by failing one of them, so that's tried again. Anything else is reported
 * rather than leaving the user behind.
 */
export async function deleteUser(id: string) {
  for (let attempt = 1; ; attempt++) {
    const { error } = await adminClient().auth.admin.deleteUser(id);
    if (!error || error.status === 404) return;
    if (attempt === 4) throw error;
    await new Promise((resolve) => setTimeout(resolve, attempt * 100));
  }
}

export function uniqueUsername(prefix: string) {
  return `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 8)}`;
}

/** Signs up someone with a finished profile. */
export async function onboardedUser(label: string, name: string) {
  const user = await signedInUser(label);
  const username = uniqueUsername(label.replace(/-/g, "_"));
  const { error } = await user.client
    .from("profiles")
    .update({ username, display_name: name, onboarded_at: new Date().toISOString() })
    .eq("id", user.id);
  if (error) throw error;
  return { ...user, username };
}

/**
 * Removes what these test users leave behind on purpose once they're deleted:
 * reports, and the audit trail, which no API role can delete from.
 */
export async function forgetModeration(userIds: string[]) {
  const ids = userIds.filter((id) => /^[0-9a-f-]{36}$/.test(id));
  if (!ids.length) return;
  const list = ids.map((id) => `'${id}'`).join(", ");
  const sql =
    `delete from public.reports where reporter_id in (${list}) or target_owner_id in (${list});` +
    `delete from public.moderation_actions where administrator_id in (${list});`;
  execFileSync("docker", [
    ...["exec", "supabase_db_keepsake", "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1"],
    ...["-q", "-c", sql],
  ]);
}

interface MailpitMessage {
  ID: string;
  Subject: string;
}

/** Waits for the newest email to an address in the local mail catcher. */
export async function latestEmail(to: string, subject: RegExp) {
  const base = process.env.TEST_MAILPIT_URL!;
  for (let attempt = 0; attempt < 40; attempt++) {
    const response = await fetch(`${base}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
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

/** A valid 40×40 PNG (solid colour). */
export function makePng() {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(40, 0);
  ihdr.writeUInt32BE(40, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const rows = Buffer.concat(
    Array.from({ length: 40 }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(120, 200)])),
  );
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * Stands in for an AI service: answers what it's told to, and remembers what it
 * was given. It says nothing about how good a real model's notes are.
 */
export function fakeAi(
  answer: Partial<Analysis> | Error | (() => Promise<Partial<Analysis>>),
  about: Partial<AiProvider> = {},
) {
  const calls: AnalysisInput[] = [];
  const provider: AiProvider & { calls: AnalysisInput[] } = {
    id: "fake",
    model: "test-model",
    vendor: "anthropic",
    seesOwn: true,
    watches: false,
    ...about,
    calls,
    async analyze(input) {
      calls.push(input);
      if (answer instanceof Error) throw answer;
      return {
        type: "image",
        confidence: 0.9,
        title: null,
        overview: null,
        takeaways: [],
        topics: [],
        suggestedTags: [],
        visibleText: null,
        details: {},
        notes: { sections: [], concepts: [], remember: [], offers: [], builtWith: [] },
        partial: false,
        ...(typeof answer === "function" ? await answer() : answer),
      };
    },
  };
  return provider;
}
