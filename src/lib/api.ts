import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import { toAppError, type ErrorCode } from "@/lib/errors";
import { logger } from "@/lib/logger";

/** Consistent JSON envelope for every API route. */
export type ApiSuccess<T> = { ok: true; data: T };
export type ApiFailure = {
  ok: false;
  error: { code: ErrorCode; message: string; details?: unknown };
};
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json<ApiSuccess<T>>({ ok: true, data }, init);
}

export function fail(error: unknown) {
  const appError = toAppError(error);

  if (appError.status >= 500) {
    logger.error("Unhandled API error", { error: appError.cause ?? appError });
  }

  return NextResponse.json<ApiFailure>(
    {
      ok: false,
      error: {
        code: appError.code,
        message: appError.message,
        ...(appError.details === undefined ? {} : { details: appError.details }),
      },
    },
    { status: appError.status },
  );
}

/**
 * Wraps a Route Handler so thrown errors become a typed `ApiFailure` response
 * rather than an HTML 500 page.
 */
export function withErrorHandling<Args extends unknown[]>(
  handler: (...args: Args) => Promise<Response>,
) {
  return async (...args: Args): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (error) {
      // Let Next.js control-flow signals (notFound, redirect, dynamic bailouts) propagate.
      unstable_rethrow(error);
      return fail(error);
    }
  };
}
