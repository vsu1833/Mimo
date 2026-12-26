import "server-only";
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import type { Readable } from "node:stream";
import { APP_NAME } from "@/config/name";
import { isInternalHostname, isPublicAddress } from "./address";

/**
 * Fetches a public web resource on behalf of a user, defensively:
 * - only http(s) on the standard ports, no credentials in the URL;
 * - every DNS answer is checked at connection time (so a host can't resolve
 *   to a private address, even after a redirect or a DNS change);
 * - redirects are followed manually and each hop is checked again;
 * - a hard deadline and a cap on (decompressed) response size.
 * Nothing user-identifying is sent: no cookies, a generic user agent.
 */

export const USER_AGENT = `${APP_NAME}Bot/1.0 (link previews)`;

export class FetchError extends Error {
  constructor(
    message: string,
    readonly code: "blocked" | "timeout" | "too_large" | "http" | "network" | "invalid",
    readonly status?: number,
  ) {
    super(message);
  }
}

export interface SafeResponse {
  /** Final URL after redirects. */
  url: string;
  status: number;
  contentType: string;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
  /** The body was cut at `maxBytes` (only when `allowTruncated`). */
  truncated: boolean;
}

export interface SafeFetchOptions {
  maxBytes?: number;
  timeoutMs?: number;
  maxRedirects?: number;
  accept?: string;
  /** Return the first `maxBytes` instead of failing when a body is larger. */
  allowTruncated?: boolean;
}

/** Ports a link may use (standard web ports only). Exported so tests can add a local port. */
export const ALLOWED_PORTS = new Set(["80", "443"]);

/** Checks a URL before connecting. Throws FetchError("blocked") when not allowed. */
export function assertFetchableUrl(raw: string | URL): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new FetchError("Invalid URL", "invalid");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new FetchError("Only http and https links can be fetched", "blocked");
  }
  if (url.username || url.password) throw new FetchError("Links with credentials", "blocked");
  if (url.port && !ALLOWED_PORTS.has(url.port)) {
    throw new FetchError("Only standard web ports can be fetched", "blocked");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) {
    if (!isPublicAddress(host)) throw new FetchError("Private network address", "blocked");
  } else if (isInternalHostname(host)) {
    throw new FetchError("Private network host", "blocked");
  }
  return url;
}

/** DNS lookup that refuses to hand out any non-public address. */
const guardedLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 4);
    const list = addresses as LookupAddress[];
    if (!list.length || list.some((entry) => !isPublicAddress(entry.address))) {
      const blockedError = Object.assign(new Error("Blocked private address"), {
        code: "EBLOCKED",
      });
      return callback(blockedError, "", 4);
    }
    if ((options as { all?: boolean }).all) {
      return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, list);
    }
    callback(null, list[0].address, list[0].family);
  });
};

function decode(stream: Readable, encoding: string | undefined): Readable {
  switch ((encoding ?? "").trim().toLowerCase()) {
    case "gzip":
    case "x-gzip":
      return stream.pipe(createGunzip());
    case "deflate":
      return stream.pipe(createInflate());
    case "br":
      return stream.pipe(createBrotliDecompress());
    default:
      return stream;
  }
}

function requestOnce(
  url: URL,
  options: Required<Omit<SafeFetchOptions, "maxRedirects">>,
  deadline: number,
) {
  return new Promise<SafeResponse & { location?: string }>((resolve, reject) => {
    const remaining = deadline - Date.now();
    if (remaining <= 0) return reject(new FetchError("Timed out", "timeout"));
    const client = url.protocol === "https:" ? https : http;
    const request = client.request(
      url,
      {
        method: "GET",
        lookup: guardedLookup,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: options.accept,
          "Accept-Encoding": "gzip, deflate, br",
          "Accept-Language": "en;q=1, *;q=0.5",
        },
        timeout: remaining,
      },
      (response) => {
        const status = response.statusCode ?? 0;
        if (status >= 300 && status < 400 && response.headers.location) {
          response.resume();
          return resolve({
            url: url.toString(),
            status,
            contentType: "",
            headers: response.headers,
            body: Buffer.alloc(0),
            truncated: false,
            location: response.headers.location,
          });
        }
        const chunks: Buffer[] = [];
        let size = 0;
        let truncated = false;
        const body = decode(response, response.headers["content-encoding"]);
        const finish = () =>
          resolve({
            url: url.toString(),
            status,
            contentType: String(response.headers["content-type"] ?? "").toLowerCase(),
            headers: response.headers,
            body: Buffer.concat(chunks),
            truncated,
          });
        body.on("data", (chunk: Buffer) => {
          if (truncated) return;
          size += chunk.length;
          if (size > options.maxBytes) {
            if (!options.allowTruncated) {
              request.destroy();
              return reject(new FetchError("Response too large", "too_large"));
            }
            chunks.push(chunk.subarray(0, chunk.length - (size - options.maxBytes)));
            truncated = true;
            request.destroy();
            return finish();
          }
          chunks.push(chunk);
        });
        body.on("end", finish);
        body.on("error", (error) =>
          truncated
            ? undefined
            : reject(
                error instanceof FetchError ? error : new FetchError(error.message, "network"),
              ),
        );
        response.on("error", (error) =>
          reject(error instanceof FetchError ? error : new FetchError(error.message, "network")),
        );
      },
    );
    request.on("timeout", () => request.destroy(new FetchError("Timed out", "timeout")));
    // Hard deadline for the whole exchange (the socket timeout above only
    // catches idle connections, not a server that sends bytes very slowly).
    const timer = setTimeout(
      () => request.destroy(new FetchError("Timed out", "timeout")),
      remaining,
    );
    request.on("close", () => clearTimeout(timer));
    request.on("error", (error: NodeJS.ErrnoException) => {
      if (error instanceof FetchError) return reject(error);
      if (error.code === "EBLOCKED") return reject(new FetchError(error.message, "blocked"));
      reject(new FetchError(error.message, "network"));
    });
    request.end();
  });
}

export async function safeFetch(input: string, options: SafeFetchOptions = {}) {
  const settings = {
    maxBytes: options.maxBytes ?? 2_000_000,
    timeoutMs: options.timeoutMs ?? 8000,
    accept: options.accept ?? "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
    allowTruncated: options.allowTruncated ?? false,
  };
  const maxRedirects = options.maxRedirects ?? 5;
  const deadline = Date.now() + settings.timeoutMs;

  let url = assertFetchableUrl(input);
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const response = await requestOnce(url, settings, deadline);
    if (!response.location) {
      if (response.status < 200 || response.status >= 300) {
        throw new FetchError(`HTTP ${response.status}`, "http", response.status);
      }
      return response as SafeResponse;
    }
    url = assertFetchableUrl(new URL(response.location, url));
  }
  throw new FetchError("Too many redirects", "network");
}

/** Fetches and parses JSON with the same protections. */
export async function safeFetchJson<T = unknown>(input: string, options: SafeFetchOptions = {}) {
  const response = await safeFetch(input, { accept: "application/json", ...options });
  try {
    return JSON.parse(response.body.toString("utf8")) as T;
  } catch {
    throw new FetchError("Invalid JSON", "invalid");
  }
}
