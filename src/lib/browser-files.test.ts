import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const src = join(process.cwd(), "src");
const code = new Map(
  readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .map((file) => [join(src, file), readFileSync(join(src, file), "utf8")]),
);
const forBrowsers = (file: string) => /^\s*"use client"/.test(code.get(file) ?? "");

/** The file of the project an import leads to. */
function fileOf(from: string, where: string) {
  const path = where.startsWith("@/") ? join(src, where.slice(2)) : join(dirname(from), where);
  return [`${path}.ts`, `${path}.tsx`, join(path, "index.ts")].find((file) => code.has(file));
}

describe('files that say "use client"', () => {
  // The server can draw a component from one, but gets an error for calling a
  // function in it, and only once a page does: nothing else tells.
  it("keep to themselves what isn't a component", () => {
    const wrong = [...code].flatMap(([file, text]) =>
      forBrowsers(file)
        ? []
        : [...text.matchAll(/import \{([^}]*)\} from "((?:@\/|\.)[^"]+)"/g)]
            .filter(([, , where]) => forBrowsers(fileOf(file, where) ?? ""))
            .flatMap(([, names, where]) =>
              names
                .split(",")
                .map((name) => name.trim())
                .filter((name) => /^(?!type )(?:[a-z]|[A-Z][A-Z\d_]+\b)/.test(name))
                .map((name) => `${relative(src, file)} takes ${name} from ${where}`),
            ),
    );
    expect(wrong).toEqual([]);
  });
});
