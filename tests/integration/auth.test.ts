import { afterAll, describe, expect, it } from "vitest";
import {
  PASSWORD,
  adminClient,
  anonClient,
  confirmLink,
  deleteUser,
  latestEmail,
  uniqueEmail,
} from "./helpers";

const APP_ORIGIN = "http://localhost:3001";
const created: string[] = [];

afterAll(async () => {
  await Promise.all(created.map(deleteUser));
});

describe("email sign-up and verification", () => {
  const email = uniqueEmail("signup");

  it("creates an unconfirmed account without a session", async () => {
    const { data, error } = await anonClient().auth.signUp({ email, password: PASSWORD });
    expect(error).toBeNull();
    expect(data.session).toBeNull();
    if (data.user) created.push(data.user.id);
  });

  it("refuses to log in before the email is confirmed", async () => {
    const { error } = await anonClient().auth.signInWithPassword({ email, password: PASSWORD });
    expect(error?.code).toBe("email_not_confirmed");
  });

  it("sends a branded confirmation email that links to the app", async () => {
    const message = await latestEmail(email, /Confirm your \w+ account/);
    const link = confirmLink(message.HTML);
    // Local development runs on port 3001 (supabase/config.jsonc `site_url`).
    expect(link.origin).toBe(APP_ORIGIN);
    expect(link.pathname).toBe("/auth/confirm");
    expect(link.searchParams.get("type")).toBe("email");
    expect(link.searchParams.get("next")).toBe("/onboarding");
    expect(link.searchParams.get("token_hash")).toBeTruthy();

    const client = anonClient();
    const { data, error } = await client.auth.verifyOtp({
      type: "email",
      token_hash: link.searchParams.get("token_hash")!,
    });
    expect(error).toBeNull();
    expect(data.session).not.toBeNull();
  });

  it("allows logging in after confirmation", async () => {
    const { data, error } = await anonClient().auth.signInWithPassword({
      email,
      password: PASSWORD,
    });
    expect(error).toBeNull();
    expect(data.session?.access_token).toBeTruthy();
  });

  it("flags an already-registered address without creating a session", async () => {
    // Supabase reports this to the server; the app's signUp action answers
    // with the same "check your inbox" message as a new sign-up, so visitors
    // can't tell which emails have accounts (verified in the browser tests).
    const { data, error } = await anonClient().auth.signUp({ email, password: PASSWORD });
    expect(error?.code).toBe("user_already_exists");
    expect(data.session).toBeNull();
  });

  it("rejects passwords shorter than 8 characters", async () => {
    const { error } = await anonClient().auth.signUp({
      email: uniqueEmail("weak"),
      password: "short1",
    });
    expect(error?.code).toBe("weak_password");
  });

  it("rejects a wrong password with a generic error", async () => {
    const { error } = await anonClient().auth.signInWithPassword({
      email,
      password: "not-the-password1",
    });
    expect(error?.code).toBe("invalid_credentials");
  });
});

describe("password recovery", () => {
  it("emails a reset link that lets the user set a new password", async () => {
    const email = uniqueEmail("reset");
    const { data: user } = await adminClient().auth.admin.createUser({
      email,
      password: PASSWORD,
      email_confirm: true,
    });
    created.push(user.user!.id);

    const { error } = await anonClient().auth.resetPasswordForEmail(email);
    expect(error).toBeNull();

    const message = await latestEmail(email, /Reset your \w+ password/);
    const link = confirmLink(message.HTML);
    expect(link.origin).toBe(APP_ORIGIN);
    expect(link.pathname).toBe("/auth/confirm");
    expect(link.searchParams.get("type")).toBe("recovery");
    expect(link.searchParams.get("next")).toBe("/update-password");

    const client = anonClient();
    const { error: verifyError } = await client.auth.verifyOtp({
      type: "recovery",
      token_hash: link.searchParams.get("token_hash")!,
    });
    expect(verifyError).toBeNull();

    const newPassword = "fresh-basil-77";
    const { error: updateError } = await client.auth.updateUser({ password: newPassword });
    expect(updateError).toBeNull();

    const oldLogin = await anonClient().auth.signInWithPassword({ email, password: PASSWORD });
    expect(oldLogin.error?.code).toBe("invalid_credentials");
    const newLogin = await anonClient().auth.signInWithPassword({ email, password: newPassword });
    expect(newLogin.error).toBeNull();
  });

  it("answers the same way for unknown addresses", async () => {
    const { error } = await anonClient().auth.resetPasswordForEmail(uniqueEmail("nobody"));
    expect(error).toBeNull();
  });

  it("can't reuse a recovery link", async () => {
    const email = uniqueEmail("reuse");
    const { data: user } = await adminClient().auth.admin.createUser({
      email,
      password: PASSWORD,
      email_confirm: true,
    });
    created.push(user.user!.id);
    await anonClient().auth.resetPasswordForEmail(email);
    const link = confirmLink((await latestEmail(email, /Reset your \w+ password/)).HTML);
    const tokenHash = link.searchParams.get("token_hash")!;

    const first = await anonClient().auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
    expect(first.error).toBeNull();
    const second = await anonClient().auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
    expect(second.error).not.toBeNull();
  });
});

describe("sessions", () => {
  it("ends the session on sign-out", async () => {
    const email = uniqueEmail("signout");
    const { data: user } = await adminClient().auth.admin.createUser({
      email,
      password: PASSWORD,
      email_confirm: true,
    });
    created.push(user.user!.id);

    const client = anonClient();
    await client.auth.signInWithPassword({ email, password: PASSWORD });
    const { data: before } = await client.auth.getClaims();
    expect(before?.claims.sub).toBe(user.user!.id);

    await client.auth.signOut();
    const { data: after } = await client.auth.getClaims();
    expect(after?.claims ?? null).toBeNull();
  });
});
