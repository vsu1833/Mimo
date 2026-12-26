import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UsernameField } from "./username-field";

const TAKEN = "That username is already taken.";
const render = (value: string, name?: string) =>
  renderToStaticMarkup(
    createElement(UsernameField, {
      value,
      onChange: () => {},
      initialValue: "ada",
      refused: name ? { name, message: TAKEN } : undefined,
    }),
  );

describe("UsernameField", () => {
  it("says why the server turned a name down", () => {
    expect(render("grace", "grace")).toContain(TAKEN);
    expect(render("@Grace", "grace")).toContain('aria-invalid="true"');
  });

  it("doesn't hold it against the next name that's typed", () => {
    const html = render("grace_h", "grace");
    expect(html).not.toContain(TAKEN);
    expect(html).not.toContain('aria-invalid="true"');
  });

  it("is fine with the name someone already has", () => {
    expect(render("ada", "grace")).not.toContain('aria-invalid="true"');
  });
});
