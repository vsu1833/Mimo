"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { ContentItem, NoteItem, QuoteItem } from "@/features/content/types";

export type OnboardingStepId = "quick-note" | "category-filter" | "save-link";

export interface OnboardingStep {
  id: OnboardingStepId;
  title: string;
  description: string;
}

export const ONBOARDING_STEPS: OnboardingStep[] = [
  {
    id: "quick-note",
    title: "Write a quick note",
    description: "Jot down a thought or quote directly in the masonry grid.",
  },
  {
    id: "category-filter",
    title: "Filter by category",
    description: "Browse Films, Recipes, Places, Software, and more.",
  },
  {
    id: "save-link",
    title: "Try saving a link",
    description: "Open the Save dialog from the top bar to preview adding items.",
  },
];

const ONBOARDING_KEY = "keepsake-preview-onboarding-v1";
const LOCAL_NOTES_KEY = "keepsake-preview-notes-v1";
const EMPTY_STEPS: OnboardingStepId[] = [];
const EMPTY_ITEMS: ContentItem[] = [];

const onboardingListeners = new Set<() => void>();
const localItemsListeners = new Set<() => void>();

let cachedStepsRaw: string | null = null;
let cachedStepsParsed: OnboardingStepId[] = EMPTY_STEPS;

function readOnboardingSteps(): OnboardingStepId[] {
  if (typeof window === "undefined") return EMPTY_STEPS;
  try {
    const raw = window.localStorage.getItem(ONBOARDING_KEY);
    if (raw === cachedStepsRaw) return cachedStepsParsed;
    cachedStepsRaw = raw;
    if (!raw) {
      cachedStepsParsed = EMPTY_STEPS;
      return cachedStepsParsed;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      cachedStepsParsed = parsed.filter(
        (id): id is OnboardingStepId =>
          id === "quick-note" || id === "category-filter" || id === "save-link",
      );
      return cachedStepsParsed;
    }
  } catch {
    // Storage unavailable
  }
  return EMPTY_STEPS;
}

function writeOnboardingSteps(steps: OnboardingStepId[]) {
  cachedStepsRaw = JSON.stringify(steps);
  cachedStepsParsed = steps;
  try {
    window.localStorage.setItem(ONBOARDING_KEY, cachedStepsRaw);
  } catch {
    // Storage unavailable
  }
  onboardingListeners.forEach((notify) => notify());
}

function subscribeOnboarding(notify: () => void) {
  onboardingListeners.add(notify);
  return () => onboardingListeners.delete(notify);
}

let cachedItemsRaw: string | null = null;
let cachedItemsParsed: ContentItem[] = EMPTY_ITEMS;

function readLocalItems(): ContentItem[] {
  if (typeof window === "undefined") return EMPTY_ITEMS;
  try {
    const raw = window.sessionStorage.getItem(LOCAL_NOTES_KEY);
    if (raw === cachedItemsRaw) return cachedItemsParsed;
    cachedItemsRaw = raw;
    if (!raw) {
      cachedItemsParsed = EMPTY_ITEMS;
      return cachedItemsParsed;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      cachedItemsParsed = parsed as ContentItem[];
      return cachedItemsParsed;
    }
  } catch {
    // Storage unavailable
  }
  return EMPTY_ITEMS;
}

function writeLocalItems(items: ContentItem[]) {
  cachedItemsRaw = JSON.stringify(items);
  cachedItemsParsed = items;
  try {
    window.sessionStorage.setItem(LOCAL_NOTES_KEY, cachedItemsRaw);
  } catch {
    // Storage unavailable
  }
  localItemsListeners.forEach((notify) => notify());
}

function subscribeLocalItems(notify: () => void) {
  localItemsListeners.add(notify);
  return () => localItemsListeners.delete(notify);
}

interface LibrarySessionValue {
  searchQuery: string;
  setSearchQuery: (value: string) => void;
  completedSteps: OnboardingStepId[];
  completeStep: (step: OnboardingStepId) => void;
  toggleStep: (step: OnboardingStepId) => void;
  resetOnboarding: () => void;
  localItems: ContentItem[];
  addQuickEntry: (input: {
    text: string;
    mode: "note" | "quote";
    title?: string;
    attribution?: string;
  }) => ContentItem;
  removeLocalItem: (id: string) => void;
  quickNoteFocusTrigger: number;
  requestQuickNoteFocus: () => void;
}

const LibrarySessionContext = createContext<LibrarySessionValue | null>(null);

export function LibrarySessionProvider({ children }: { children: ReactNode }) {
  const [searchQuery, setSearchQuery] = useState("");
  const [quickNoteFocusTrigger, setQuickNoteFocusTrigger] = useState(0);

  const completedSteps = useSyncExternalStore(
    subscribeOnboarding,
    readOnboardingSteps,
    () => EMPTY_STEPS,
  );

  const localItems = useSyncExternalStore(subscribeLocalItems, readLocalItems, () => EMPTY_ITEMS);

  const completeStep = useCallback((step: OnboardingStepId) => {
    const current = readOnboardingSteps();
    if (current.includes(step)) return;
    writeOnboardingSteps([...current, step]);
  }, []);

  const toggleStep = useCallback((step: OnboardingStepId) => {
    const current = readOnboardingSteps();
    if (current.includes(step)) {
      writeOnboardingSteps(current.filter((item) => item !== step));
    } else {
      writeOnboardingSteps([...current, step]);
    }
  }, []);

  const resetOnboarding = useCallback(() => {
    writeOnboardingSteps([]);
  }, []);

  const addQuickEntry = useCallback(
    ({
      text,
      mode,
      title,
      attribution,
    }: {
      text: string;
      mode: "note" | "quote";
      title?: string;
      attribution?: string;
    }) => {
      const trimmed = text.trim();
      const now = new Date().toISOString();
      const id = `local-${mode}-${Date.now()}`;
      const derivedTitle = title?.trim() || trimmed.split(/\r?\n/)[0]?.slice(0, 64) || "Quick note";

      const entry: NoteItem | QuoteItem =
        mode === "quote"
          ? {
              id,
              kind: "quote",
              title: derivedTitle,
              text: trimmed,
              attribution: attribution?.trim() || "Personal highlight",
              savedAt: now,
              note: "Created in Quick Note (local preview only)",
            }
          : {
              id,
              kind: "note",
              title: derivedTitle,
              body: trimmed,
              savedAt: now,
              note: "Created in Quick Note (local preview only)",
            };

      writeLocalItems([entry, ...readLocalItems()]);
      completeStep("quick-note");
      return entry;
    },
    [completeStep],
  );

  const removeLocalItem = useCallback((id: string) => {
    writeLocalItems(readLocalItems().filter((item) => item.id !== id));
  }, []);

  const requestQuickNoteFocus = useCallback(() => {
    setQuickNoteFocusTrigger((count) => count + 1);
  }, []);

  const value = useMemo<LibrarySessionValue>(
    () => ({
      searchQuery,
      setSearchQuery,
      completedSteps,
      completeStep,
      toggleStep,
      resetOnboarding,
      localItems,
      addQuickEntry,
      removeLocalItem,
      quickNoteFocusTrigger,
      requestQuickNoteFocus,
    }),
    [
      searchQuery,
      completedSteps,
      completeStep,
      toggleStep,
      resetOnboarding,
      localItems,
      addQuickEntry,
      removeLocalItem,
      quickNoteFocusTrigger,
      requestQuickNoteFocus,
    ],
  );

  return <LibrarySessionContext.Provider value={value}>{children}</LibrarySessionContext.Provider>;
}

export function useLibrarySession() {
  const ctx = useContext(LibrarySessionContext);
  if (!ctx) throw new Error("useLibrarySession must be used inside <LibrarySessionProvider>");
  return ctx;
}
