import { NextRequest, type NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_ENDED } from "@/lib/call-action";
import { proxy } from "./proxy";

const session = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/lib/supabase/proxy", () => ({
  updateSession: async () => ({
    userId: session.userId,
    withSession: (response: NextResponse) => response,
  }),
}));

const ask = (path: string, init?: { method: string; headers?: Record<string, string> }) =>
  proxy(new NextRequest(new URL(path, "http://localhost:3001"), init));
/** How the browser sends a Server Action. */
const change = { method: "POST", headers: { "next-action": "4f2a" } };
const passedOn = (response: Response) => response.headers.get("x-middleware-next") === "1";

describe("proxy, signed out", () => {
  beforeEach(() => {
    session.userId = null;
  });

  it("sends app pages to the log in page and remembers them", async () => {
    const response = await ask("/library/books?sort=title");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3001/login?next=%2Flibrary%2Fbooks%3Fsort%3Dtitle",
    );
  });

  it("tells an open page that its session ended, instead of redirecting what it sends", async () => {
    const response = await ask("/profile/edit", change);
    expect(response.status).toBe(401);
    expect(response.headers.get("location")).toBeNull();
    // Next only passes the text on when it's exactly this type.
    expect(response.headers.get("content-type")).toBe("text/plain");
    expect(await response.text()).toBe(SESSION_ENDED);
  });

  it("lets public pages answer for themselves", async () => {
    expect(passedOn(await ask("/p/1", change))).toBe(true);
    expect(passedOn(await ask("/login", change))).toBe(true);
  });
});

describe("proxy, signed in", () => {
  it("lets changes through", async () => {
    session.userId = "someone";
    expect(passedOn(await ask("/profile/edit", change))).toBe(true);
  });
});
