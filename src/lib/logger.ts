type LogLevel = "debug" | "info" | "warn" | "error";
type LogContext = Record<string, unknown>;

const isProduction = process.env.NODE_ENV === "production";

function serializeError(error: unknown) {
  if (error instanceof Error) {
    return { name: error.name, message: error.message, stack: error.stack };
  }
  return error;
}

function write(level: LogLevel, message: string, context?: LogContext) {
  if (level === "debug" && isProduction) return;

  const payload = context?.error ? { ...context, error: serializeError(context.error) } : context;

  if (isProduction) {
    // One JSON object per line: readable by any log drain.
    console[level](JSON.stringify({ level, message, time: new Date().toISOString(), ...payload }));
  } else {
    console[level](`[${level}] ${message}`, payload ?? "");
  }
}

/**
 * Minimal structured logger. Swap the transport here (e.g. an error-tracking
 * service) without touching call sites.
 */
export const logger = {
  debug: (message: string, context?: LogContext) => write("debug", message, context),
  info: (message: string, context?: LogContext) => write("info", message, context),
  warn: (message: string, context?: LogContext) => write("warn", message, context),
  error: (message: string, context?: LogContext) => write("error", message, context),
};
