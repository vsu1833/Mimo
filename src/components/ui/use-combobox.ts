"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";

/**
 * Keyboard and screen-reader wiring for a text box with a list of suggestions
 * under it (the WAI-ARIA combobox pattern). Focus stays in the box: arrows
 * move through the list, Enter chooses, Escape puts the list away.
 */
export function useCombobox({
  count,
  open,
  resetKey,
  onChoose,
  onSubmit,
  onDismiss,
}: {
  /** How many options are listed now. */
  count: number;
  open: boolean;
  /** Nothing is highlighted any more once this changes. */
  resetKey: string;
  onChoose: (index: number) => void;
  /** Enter with nothing highlighted. Without this it chooses the first option. */
  onSubmit?: () => void;
  onDismiss: () => void;
}) {
  const id = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const [active, setActive] = useState({ key: resetKey, index: -1 });
  const index = open && active.key === resetKey && active.index < count ? active.index : -1;
  const setIndex = (next: number) => setActive({ key: resetKey, index: next });

  useEffect(() => {
    if (index >= 0) {
      listRef.current
        ?.querySelector(`[data-option="${index}"]`)
        ?.scrollIntoView({ block: "nearest" });
    }
  }, [index]);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Enter and the arrows belong to the keyboard while it composes a word.
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape" && open) {
      // Only the list goes; the dialog around it stays.
      event.preventDefault();
      event.stopPropagation();
      onDismiss();
    } else if (event.key === "ArrowDown" && count) {
      event.preventDefault();
      setIndex(index + 1 >= count ? 0 : index + 1);
    } else if (event.key === "ArrowUp" && count) {
      event.preventDefault();
      setIndex(index <= 0 ? count - 1 : index - 1);
    } else if (event.key === "Enter") {
      if (index < 0 && onSubmit) {
        event.preventDefault();
        onSubmit();
      } else if (open && count) {
        event.preventDefault();
        // The first one is what was meant when none has been picked out.
        onChoose(Math.max(index, 0));
      }
    }
  };

  return {
    active: index,
    inputProps: {
      role: "combobox" as const,
      "aria-autocomplete": "list" as const,
      "aria-expanded": open && count > 0,
      "aria-controls": `${id}-list`,
      "aria-activedescendant": index >= 0 ? `${id}-${index}` : undefined,
      onKeyDown,
    },
    listProps: { ref: listRef, id: `${id}-list`, role: "listbox" as const },
    optionProps: (at: number) => ({
      id: `${id}-${at}`,
      role: "option" as const,
      "aria-selected": at === index,
      "data-option": at,
      onPointerMove: () => {
        if (at !== index) setIndex(at);
      },
      // The text box keeps the focus, and on phones the keyboard stays put.
      onMouseDown: (event: MouseEvent) => event.preventDefault(),
      onClick: () => onChoose(at),
    }),
  };
}
