import { describe, expect, it } from "vitest";
import { isAllowed, parseRobots } from "./robots";

describe("robots.txt", () => {
  const text = `
# comment
User-agent: OtherBot
Disallow: /

User-agent: *
Disallow: /private
Allow: /private/press
Disallow: /*.pdf$
Disallow: /search?

User-agent: MimiBot
User-agent: AnotherBot
Disallow: /drafts
`;

  it("uses the group for our agent when there is one", () => {
    const rules = parseRobots(text);
    expect(isAllowed(rules, "/drafts/1")).toBe(false);
    // Our group replaces the * group entirely.
    expect(isAllowed(rules, "/private")).toBe(true);
  });

  it("falls back to the * group, with longest match and wildcards", () => {
    const rules = parseRobots(text, "SomeoneElse");
    expect(isAllowed(rules, "/private/x")).toBe(false);
    expect(isAllowed(rules, "/private/press/today")).toBe(true);
    expect(isAllowed(rules, "/files/a.pdf")).toBe(false);
    expect(isAllowed(rules, "/files/a.pdf?x=1")).toBe(true);
    expect(isAllowed(rules, "/search?q=x")).toBe(false);
    expect(isAllowed(rules, "/")).toBe(true);
  });

  it("handles sites that allow or forbid everything", () => {
    expect(isAllowed("allow-all", "/anything")).toBe(true);
    expect(isAllowed(parseRobots(""), "/x")).toBe(true);
    expect(isAllowed(parseRobots("User-agent: *\nDisallow: /"), "/x")).toBe(false);
    expect(isAllowed(parseRobots("User-agent: *\nDisallow:"), "/x")).toBe(true);
  });
});

describe("AI opt-outs", () => {
  it("reads the groups sites use to block AI tools", () => {
    const text = `User-agent: anthropic-ai\nDisallow: /\n\nUser-agent: *\nDisallow:`;
    expect(isAllowed(parseRobots(text), "/recipe")).toBe(true);
    expect(isAllowed(parseRobots(text, "anthropic-ai"), "/recipe")).toBe(false);
    expect(isAllowed(parseRobots(text, "claudebot"), "/recipe")).toBe(true);
  });
});
