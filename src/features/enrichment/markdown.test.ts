import { describe, expect, it } from "vitest";
import { readMarkdown } from "./markdown";

const README = `<!-- a comment -->
<h1 align="center">
  <img src="logo.svg" alt="Logo"> Slate
</h1>

[![Build](https://img.shields.io/b.svg)](https://ci.example.com) ![npm](https://img.shields.io/n.svg)

A **small** framework for [writing editors](https://example.com), by \`@ana\` and snake_case_fans.

## Table of contents

- [Features](#features)

## ✨ Features

- 🚀 **Fast**: opens in \`20 ms\`
- Works offline
  - even on a phone
* [Plugins](./docs/plugins.md) for everything

### Not one of them
- A nested note

## Install

\`\`\`bash
# not a heading
npm install slate
\`\`\`

Setup
-----

| Option | Meaning |
| ------ | ------- |
| \`deep\` | Goes further |

## License

MIT

## Highlights

  * Indented \\& listed
  * Twice

[docs]: https://example.com/docs
`;

describe("reading a README", () => {
  const { text, parts, features } = readMarkdown(README);

  it("keeps its words, without badges, pictures and markup", () => {
    expect(text).toContain("A small framework for writing editors, by @ana and snake_case_fans.");
    expect(text).toContain("npm install slate");
    expect(text).toContain("deep Goes further");
    expect(text).not.toMatch(/contents|- Features/i);
    expect(text).not.toMatch(/shields|<h1|\*\*|\]\(|a comment|example\.com\/docs/);
  });

  it("knows its sections, but not the ones every project has", () => {
    expect(parts.map(({ title }) => title)).toEqual(["Features", "Install", "Setup", "Highlights"]);
  });

  it("lists the features it names itself", () => {
    expect(features).toEqual([
      "Fast: opens in 20 ms",
      "Works offline",
      "Plugins for everything",
      "A nested note",
      "Indented & listed",
      "Twice",
    ]);
  });

  it("has nothing to say about an empty one", () => {
    expect(readMarkdown("")).toEqual({ text: "", parts: [], features: [] });
  });
});
