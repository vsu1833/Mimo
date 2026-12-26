"use client";

import { CircleCheck, Info, TriangleAlert, X } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";

type ToastTone = "info" | "success" | "error";

export interface ToastOptions {
  title: string;
  description?: string;
  tone?: ToastTone;
  /** Milliseconds before auto-dismiss. */
  duration?: number;
  /** One follow-up action, such as Undo. Clicking it also dismisses the toast. */
  action?: { label: string; onClick: () => void };
}

interface ToastRecord extends Required<Omit<ToastOptions, "description" | "action">> {
  id: number;
  description?: string;
  action?: ToastOptions["action"];
}

const ToastContext = createContext<((options: ToastOptions) => void) | null>(null);

const icons = { info: Info, success: CircleCheck, error: TriangleAlert };
const iconTones = { info: "text-ink-muted", success: "text-success", error: "text-danger" };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const toast = useCallback(
    ({ tone = "info", duration = 4500, ...rest }: ToastOptions) => {
      const id = nextId.current++;
      // Keep at most three visible.
      setToasts((current) => [...current.slice(-2), { id, tone, duration, ...rest }]);
      window.setTimeout(() => dismiss(id), duration);
    },
    [dismiss],
  );

  const value = useMemo(() => toast, [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--spacing-bottomnav)+env(safe-area-inset-bottom)+0.75rem)] z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6"
      >
        {toasts.map((item) => {
          const Icon = icons[item.tone];
          return (
            <div
              key={item.id}
              role={item.tone === "error" ? "alert" : "status"}
              className="pointer-events-auto flex w-full max-w-sm animate-toast-in items-start gap-3 rounded-card border border-line bg-surface-raised px-4 py-3 shadow-3"
            >
              <Icon
                className={cn("mt-0.5 size-[1.125rem] shrink-0", iconTones[item.tone])}
                aria-hidden
              />
              <div className="flex-1 text-sm">
                <p className="font-medium text-ink">{item.title}</p>
                {item.description ? (
                  <p className="mt-0.5 leading-relaxed text-ink-muted">{item.description}</p>
                ) : null}
              </div>
              {item.action ? (
                <button
                  type="button"
                  onClick={() => {
                    dismiss(item.id);
                    item.action?.onClick();
                  }}
                  className="-my-1 shrink-0 rounded-control px-2.5 py-1.5 text-sm font-medium text-ink underline decoration-line-strong underline-offset-4 transition-colors hover:bg-surface-muted"
                >
                  {item.action.label}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Dismiss notification"
                className="-m-1 rounded-control p-1.5 text-ink-subtle transition-colors hover:text-ink"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const toast = useContext(ToastContext);
  if (!toast) throw new Error("useToast must be used inside <ToastProvider>");
  return toast;
}
