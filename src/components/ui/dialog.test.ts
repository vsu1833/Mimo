import { describe, expect, it, vi } from "vitest";
import { syncModal } from "./dialog";

function fakeDialog() {
  const dialog = {
    open: false,
    showModal: vi.fn(() => void (dialog.open = true)),
    close: vi.fn(() => void (dialog.open = false)),
    querySelector: vi.fn(() => null),
  };
  return dialog;
}

describe("syncModal", () => {
  it("opens and closes with `open`", () => {
    const dialog = fakeDialog();
    syncModal(dialog, true);
    expect(dialog.open).toBe(true);
    syncModal(dialog, false);
    expect(dialog.open).toBe(false);
  });

  // After "Create a map", the dialog stayed modal in the hidden previous page
  // and nothing on the new page could be clicked.
  it("doesn't stay modal when its page is put away while it's open", () => {
    const dialog = fakeDialog();
    const leave = syncModal(dialog, true);
    leave();
    expect(dialog.open).toBe(false);
  });

  it("opens again when the page comes back", () => {
    const dialog = fakeDialog();
    syncModal(dialog, true)();
    syncModal(dialog, true);
    expect(dialog.open).toBe(true);
    expect(dialog.showModal).toHaveBeenCalledTimes(2);
  });
});
