import { execSync } from "node:child_process";

/**
 * Reads the local stack's URL and keys from the Supabase CLI, so no keys are
 * stored in the repository. Fails with instructions if the stack isn't running.
 */
export default function setup() {
  let status: Record<string, string>;
  try {
    const output = execSync("npx supabase status -o json", {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    status = JSON.parse(output.slice(output.indexOf("{")));
  } catch {
    throw new Error("Local Supabase isn't running. Start it with `npm run db:start`.");
  }

  process.env.TEST_SUPABASE_URL = status.API_URL;
  process.env.TEST_SUPABASE_PUBLISHABLE_KEY = status.PUBLISHABLE_KEY;
  process.env.TEST_SUPABASE_SECRET_KEY = status.SECRET_KEY;
  process.env.TEST_MAILPIT_URL = status.MAILPIT_URL ?? "http://127.0.0.1:54324";
}
