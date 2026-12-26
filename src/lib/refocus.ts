import type { MouseEvent } from "react";

/** Moving a row takes its button out of the page for a moment, and the focus with it. */
export function refocus({ currentTarget: button }: MouseEvent<HTMLButtonElement>) {
  requestAnimationFrame(() => {
    const other = button.previousElementSibling ?? button.nextElementSibling;
    const target = button.disabled ? other : button;
    if (target instanceof HTMLElement) target.focus();
  });
}
