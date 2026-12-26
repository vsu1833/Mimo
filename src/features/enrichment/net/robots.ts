import "server-only";
import { APP_NAME } from "@/config/name";
import { FetchError, safeFetch } from "./safe-fetch";

/**
 * robots.txt support (RFC 9309), so page fetches respect what a site allows
 * for automated clients. Official oEmbed APIs are separate endpoints made for
 * this purpose and don't go through this check.
 */

const AGENT = `${APP_NAME}Bot`.toLowerCase();
const TTL_MS = 60 * 60 * 1000;
const cache = new Map<string, { body: string; expires: number }>();

export interface RobotsRule {
  allow: boolean;
  pattern: string;
}
export type RobotsRules = RobotsRule[] | "allow-all";

/** Picks the rules for our agent (or `*`) from a robots.txt body. */
export function parseRobots(text: string, agent = AGENT): RobotsRule[] {
  const groups: { agents: string[]; rules: RobotsRule[] }[] = [];
  let current: { agents: string[]; rules: RobotsRule[] } | null = null;
  let lastWasAgent = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, "").trim();
    const match = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!match) continue;
    const key = match[1].toLowerCase();
    const value = match[2].trim();
    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (key === "allow" || key === "disallow") {
      if (key === "disallow" && !value) continue; // "Disallow:" allows everything
      current.rules.push({ allow: key === "allow", pattern: value });
    }
  }

  const specific = groups.filter((group) =>
    group.agents.some((name) => agent.startsWith(name) && name !== "*"),
  );
  const chosen = specific.length ? specific : groups.filter((group) => group.agents.includes("*"));
  return chosen.flatMap((group) => group.rules);
}

function ruleMatches(pattern: string, path: string) {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const regex = new RegExp(
    "^" +
      body
        .split("*")
        .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
        .join(".*") +
      (anchored ? "$" : ""),
  );
  return regex.test(path);
}

/** Longest matching rule wins; on a tie, Allow wins. */
export function isAllowed(rules: RobotsRules, path: string) {
  if (rules === "allow-all") return true;
  let best: RobotsRule | null = null;
  for (const rule of rules) {
    if (!ruleMatches(rule.pattern, path)) continue;
    if (
      !best ||
      rule.pattern.length > best.pattern.length ||
      (rule.pattern.length === best.pattern.length && rule.allow)
    ) {
      best = rule;
    }
  }
  return best ? best.allow : true;
}

/**
 * robots.txt body for an origin; a missing one (4xx) allows everything (RFC
 * 9309). Throws when the site can't be reached or has an error of its own: then
 * the page isn't read either, for that reason and not because it's forbidden.
 */
async function robotsFor(origin: string): Promise<string> {
  const cached = cache.get(origin);
  if (cached && cached.expires > Date.now()) return cached.body;
  let body: string;
  try {
    const response = await safeFetch(`${origin}/robots.txt`, {
      maxBytes: 500_000,
      allowTruncated: true,
      accept: "text/plain,*/*;q=0.5",
    });
    body = response.body.toString("utf8");
  } catch (error) {
    if (!(error instanceof FetchError && error.code === "http" && (error.status ?? 0) < 500)) {
      throw error;
    }
    body = "allow-all";
  }
  cache.set(origin, { body, expires: Date.now() + TTL_MS });
  return body;
}

function rulesIn(body: string, agent: string): RobotsRules {
  return body === "allow-all" ? body : parseRobots(body, agent);
}

/** Whether a page may be fetched under the site's robots.txt. */
export async function robotsAllow(url: string) {
  const parsed = new URL(url);
  const body = await robotsFor(parsed.origin);
  return isAllowed(rulesIn(body, AGENT), parsed.pathname + parsed.search);
}

/** Names sites use to keep their pages from the AI tools of the companies Mimi can ask. */
const AI_AGENTS = {
  anthropic: ["anthropic-ai", "claudebot", "claude-web", "claude-user"],
  google: ["google-extended"],
};
export type AiVendor = keyof typeof AI_AGENTS;

/**
 * Whose AI tools a site's robots.txt asks not to use this page. It still gets
 * a normal link preview, but its text isn't sent to them.
 */
export async function aiOptOuts(url: string): Promise<AiVendor[]> {
  const parsed = new URL(url);
  const body = await robotsFor(parsed.origin);
  const path = parsed.pathname + parsed.search;
  return (Object.keys(AI_AGENTS) as AiVendor[]).filter((vendor) =>
    AI_AGENTS[vendor].some((agent) => !isAllowed(rulesIn(body, agent), path)),
  );
}
