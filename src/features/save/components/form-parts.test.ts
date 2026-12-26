import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SaveFooter } from "./form-parts";

const saveButton = (props: Partial<ComponentProps<typeof SaveFooter>> = {}) =>
  renderToStaticMarkup(
    createElement(SaveFooter, {
      label: "Save movie",
      pending: false,
      onCancel: () => {},
      ...props,
    }),
  ).match(/<button type="submit"[^>]*>/)![0];

describe("the button that saves", () => {
  it("has the focus when there's nothing to fill in first", () => {
    expect(saveButton({ ready: true })).toContain('autofocus=""');
    expect(saveButton()).not.toContain("autofocus");
  });

  it("keeps the focus while saving, for another try if that fails", () => {
    expect(saveButton({ pending: true })).toContain('aria-disabled="true"');
    expect(saveButton({ pending: true })).not.toMatch(/ disabled=/);
    expect(saveButton({ disabled: true })).toMatch(/ disabled=/);
  });
});
