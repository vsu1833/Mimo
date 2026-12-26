import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The real guard refuses loopback (that's the point). For these tests only,
// 127.0.0.1 counts as "public" so the code can be exercised against a local
// server; every other private address stays blocked.
vi.mock("./address", async (importOriginal) => {
  const original = await importOriginal<typeof import("./address")>();
  return {
    ...original,
    isPublicAddress: (address: string) =>
      address === "127.0.0.1" || original.isPublicAddress(address),
  };
});

const { ALLOWED_PORTS, FetchError, safeFetch } = await import("./safe-fetch");

let server: Server;
let base: string;
const seen: Record<string, string | undefined>[] = [];

beforeAll(async () => {
  server = createServer((request, response) => {
    seen.push({
      path: request.url,
      ua: request.headers["user-agent"],
      cookie: request.headers.cookie,
    });
    const path = request.url ?? "/";
    if (path === "/ok") {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return response.end("<title>Hello</title>");
    }
    if (path === "/redirect-ok") {
      response.writeHead(302, { location: "/ok" });
      return response.end();
    }
    if (path === "/redirect-private") {
      response.writeHead(302, { location: "http://10.0.0.1/admin" });
      return response.end();
    }
    if (path === "/redirect-metadata") {
      response.writeHead(301, { location: "http://169.254.169.254/latest/meta-data/" });
      return response.end();
    }
    if (path === "/redirect-file") {
      response.writeHead(302, { location: "file:///etc/passwd" });
      return response.end();
    }
    if (path === "/redirect-loop") {
      response.writeHead(302, { location: "/redirect-loop" });
      return response.end();
    }
    if (path === "/big") {
      response.writeHead(200, { "content-type": "text/plain" });
      return response.end(Buffer.alloc(300_000, 97));
    }
    if (path === "/bomb") {
      // 50 MB of zeros, a few KB on the wire.
      response.writeHead(200, { "content-type": "text/plain", "content-encoding": "gzip" });
      return response.end(gzipSync(Buffer.alloc(50_000_000)));
    }
    if (path === "/slow") {
      response.writeHead(200, { "content-type": "text/plain" });
      // Keeps the connection busy forever, a byte at a time.
      const timer = setInterval(() => response.write("a"), 50);
      response.on("close", () => clearInterval(timer));
      return;
    }
    if (path === "/missing") {
      response.writeHead(404);
      return response.end();
    }
    response.writeHead(500);
    response.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  ALLOWED_PORTS.add(String(port));
  base = `http://127.0.0.1:${port}`;
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

async function failure(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof FetchError) return error.code;
    throw error;
  }
  return "succeeded";
}

describe("safeFetch", () => {
  it("fetches a page with a generic user agent and no cookies", async () => {
    const response = await safeFetch(`${base}/ok`);
    expect(response.status).toBe(200);
    expect(response.body.toString()).toContain("Hello");
    const request = seen.find((entry) => entry.path === "/ok");
    expect(request?.ua).toMatch(/^MimiBot\//);
    expect(request?.cookie).toBeUndefined();
  });

  it("follows redirects to allowed addresses", async () => {
    const response = await safeFetch(`${base}/redirect-ok`);
    expect(response.url).toBe(`${base}/ok`);
  });

  it("re-checks every redirect and refuses private destinations", async () => {
    expect(await failure(safeFetch(`${base}/redirect-private`))).toBe("blocked");
    expect(await failure(safeFetch(`${base}/redirect-metadata`))).toBe("blocked");
    expect(await failure(safeFetch(`${base}/redirect-file`))).toBe("blocked");
  });

  it("stops redirect loops", async () => {
    expect(await failure(safeFetch(`${base}/redirect-loop`, { maxRedirects: 3 }))).toBe("network");
  });

  it("refuses private addresses before connecting", async () => {
    expect(await failure(safeFetch("http://10.0.0.1/"))).toBe("blocked");
    expect(await failure(safeFetch("http://localhost/"))).toBe("blocked");
  });

  it("enforces the size limit, or truncates when asked", async () => {
    expect(await failure(safeFetch(`${base}/big`, { maxBytes: 100_000 }))).toBe("too_large");
    const partial = await safeFetch(`${base}/big`, { maxBytes: 100_000, allowTruncated: true });
    expect(partial.truncated).toBe(true);
    expect(partial.body.length).toBe(100_000);
  });

  it("limits the decompressed size (compression bombs)", async () => {
    expect(await failure(safeFetch(`${base}/bomb`, { maxBytes: 1_000_000 }))).toBe("too_large");
  });

  it("enforces an overall deadline even when bytes keep trickling in", async () => {
    const started = Date.now();
    expect(await failure(safeFetch(`${base}/slow`, { timeoutMs: 600 }))).toBe("timeout");
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it("reports HTTP errors with their status", async () => {
    try {
      await safeFetch(`${base}/missing`);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(FetchError);
      expect((error as InstanceType<typeof FetchError>).status).toBe(404);
    }
  });
});
