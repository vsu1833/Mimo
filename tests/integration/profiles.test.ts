import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  adminClient,
  anonClient,
  deleteUser,
  signedInUser,
  uniqueUsername,
  url,
  type Client,
} from "./helpers";

type User = Awaited<ReturnType<typeof signedInUser>>;

let alice: User;
let bob: User;
const aliceName = uniqueUsername("alice");

/** Moves a user through onboarding so their profile becomes public. */
async function onboard(user: User, username: string) {
  const { error } = await user.client
    .from("profiles")
    .update({ username, display_name: "Test Person", onboarded_at: new Date().toISOString() })
    .eq("id", user.id);
  if (error) throw error;
}

beforeAll(async () => {
  alice = await signedInUser("alice");
  bob = await signedInUser("bob");
  await onboard(alice, aliceName);
});

afterAll(async () => {
  await Promise.all([alice && deleteUser(alice.id), bob && deleteUser(bob.id)]);
});

describe("profile creation", () => {
  it("creates a private profile with a provisional username for every new user", async () => {
    const { data, error } = await bob.client.from("profiles").select("*").eq("id", bob.id).single();
    expect(error).toBeNull();
    expect(data?.username).toMatch(/^user_[0-9a-f]{10}$/);
    expect(data?.display_name).toBe("New member");
    expect(data?.onboarded_at).toBeNull();
  });

  it("never stores the email address on the profile", async () => {
    const { data } = await bob.client.from("profiles").select("*").eq("id", bob.id).single();
    const serialized = JSON.stringify(data);
    expect(serialized).not.toContain(bob.email);
    expect(Object.keys(data ?? {})).not.toContain("email");
  });
});

describe("public visibility", () => {
  it("lets anyone read completed profiles", async () => {
    const { data } = await anonClient()
      .from("profiles")
      .select("username")
      .eq("username", aliceName);
    expect(data).toEqual([{ username: aliceName }]);
  });

  it("hides profiles that haven't finished onboarding, even from other users", async () => {
    const anon = await anonClient().from("profiles").select("id").eq("id", bob.id);
    const asAlice = await alice.client.from("profiles").select("id").eq("id", bob.id);
    expect(anon.data).toEqual([]);
    expect(asAlice.data).toEqual([]);
  });

  it("doesn't expose auth.users through the API", async () => {
    const result = await (anonClient() as unknown as Client)
      .schema("auth" as "public")
      .from("users" as "profiles")
      .select("*");
    expect(result.data).toBeNull();
    expect(result.error).not.toBeNull();
  });
});

describe("profile modification", () => {
  it("lets a user edit their own profile", async () => {
    const { data, error } = await alice.client
      .from("profiles")
      .update({ bio: "Slow films and small restaurants.", interests: ["movies", "food"] })
      .eq("id", alice.id)
      .select("bio, interests")
      .single();
    expect(error).toBeNull();
    expect(data).toEqual({
      bio: "Slow films and small restaurants.",
      interests: ["movies", "food"],
    });
  });

  it("silently ignores attempts to edit someone else's profile", async () => {
    const { data, error } = await bob.client
      .from("profiles")
      .update({ bio: "hacked" })
      .eq("id", alice.id)
      .select();
    expect(error).toBeNull();
    expect(data).toEqual([]);
    const { data: check } = await adminClient()
      .from("profiles")
      .select("bio")
      .eq("id", alice.id)
      .single();
    expect(check?.bio).not.toBe("hacked");
  });

  it("blocks anonymous edits", async () => {
    const { data } = await anonClient()
      .from("profiles")
      .update({ bio: "hacked" })
      .eq("id", alice.id)
      .select();
    expect(data ?? []).toEqual([]);
  });

  it("rejects changes to protected columns", async () => {
    const created = await alice.client
      .from("profiles")
      .update({ created_at: "2000-01-01T00:00:00Z" })
      .eq("id", alice.id);
    expect(created.error?.code).toBe("42501");
    const id = await alice.client.from("profiles").update({ id: bob.id }).eq("id", alice.id);
    expect(id.error?.code).toBe("42501");
  });

  it("doesn't let users create or delete profile rows", async () => {
    const insert = await alice.client
      .from("profiles")
      .insert({ id: crypto.randomUUID(), username: uniqueUsername("fake"), display_name: "Fake" });
    expect(insert.error).not.toBeNull();
    const del = await alice.client.from("profiles").delete().eq("id", alice.id).select();
    expect(del.data ?? []).toEqual([]);
    const { count } = await adminClient()
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("id", alice.id);
    expect(count).toBe(1);
  });

  it("keeps a profile public once onboarding is complete", async () => {
    await alice.client.from("profiles").update({ onboarded_at: null }).eq("id", alice.id);
    const { data } = await anonClient().from("profiles").select("id").eq("id", alice.id);
    expect(data).toHaveLength(1);
  });

  it("enforces field rules in the database", async () => {
    const cases = [
      { website: "javascript:alert(1)" },
      { bio: "x".repeat(281) },
      { interests: ["skydiving"] },
      {
        social_links: [
          "https://a.example",
          "https://b.example",
          "https://c.example",
          "https://d.example",
          "https://e.example",
        ],
      },
      { display_name: "   " },
    ];
    for (const update of cases) {
      const { error } = await alice.client.from("profiles").update(update).eq("id", alice.id);
      expect(error?.code, JSON.stringify(update)).toBe("23514");
    }
  });
});

describe("usernames", () => {
  it("are unique", async () => {
    const { error } = await bob.client
      .from("profiles")
      .update({ username: aliceName })
      .eq("id", bob.id);
    expect(error?.code).toBe("23505");
  });

  it.each(["Alice_Upper", "ab", "has space", "admin", "settings"])("rejects %s", async (name) => {
    const { error } = await bob.client.from("profiles").update({ username: name }).eq("id", bob.id);
    expect(error?.code).toBe("23514");
  });

  it("can be checked for availability by signed-in users only", async () => {
    const taken = await bob.client.rpc("username_available", { name: aliceName });
    const free = await bob.client.rpc("username_available", { name: uniqueUsername("free") });
    const own = await alice.client.rpc("username_available", { name: aliceName });
    const reserved = await bob.client.rpc("username_available", { name: "admin" });
    expect(taken.data).toBe(false);
    expect(free.data).toBe(true);
    expect(own.data).toBe(true);
    expect(reserved.data).toBe(false);

    const anon = await anonClient().rpc("username_available", { name: aliceName });
    expect(anon.error).not.toBeNull();
  });
});

describe("profile images", () => {
  const bucket = "profile-images";
  const png = () =>
    new Blob([Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201b2a6f6a40000000049454e44ae426082", "hex")], { type: "image/png" }); // prettier-ignore

  it("lets users upload to their own folder, and anyone view the result", async () => {
    const path = `${alice.id}/avatar-${Date.now()}.png`;
    const upload = await alice.client.storage.from(bucket).upload(path, png(), {
      contentType: "image/png",
    });
    expect(upload.error).toBeNull();

    const { error } = await alice.client
      .from("profiles")
      .update({ avatar_path: path })
      .eq("id", alice.id);
    expect(error).toBeNull();

    const seen = await anonClient().storage.from(bucket).download(path);
    expect(seen.error).toBeNull();
    // Only by going through the rules: there's no public address to skip them.
    const direct = await fetch(`${url()}/storage/v1/object/public/${bucket}/${path}`);
    expect(direct.ok).toBe(false);
  });

  it("blocks uploads into another user's folder", async () => {
    const { error } = await bob.client.storage
      .from(bucket)
      .upload(`${alice.id}/avatar-${Date.now()}.png`, png(), { contentType: "image/png" });
    expect(error).not.toBeNull();
  });

  it("blocks anonymous uploads", async () => {
    const { error } = await anonClient()
      .storage.from(bucket)
      .upload(`${alice.id}/avatar-${Date.now()}.png`, png(), { contentType: "image/png" });
    expect(error).not.toBeNull();
  });

  it("doesn't let users delete or overwrite another user's images", async () => {
    const path = `${alice.id}/cover-${Date.now()}.png`;
    await alice.client.storage.from(bucket).upload(path, png(), { contentType: "image/png" });

    const removed = await bob.client.storage.from(bucket).remove([path]);
    expect(removed.data ?? []).toEqual([]);
    const overwrite = await bob.client.storage
      .from(bucket)
      .upload(path, png(), { contentType: "image/png", upsert: true });
    expect(overwrite.error).not.toBeNull();

    const listed = await alice.client.storage.from(bucket).list(alice.id);
    expect(listed.data?.map((file) => file.name)).toContain(path.split("/")[1]);
  });

  it("rejects SVGs and oversized files", async () => {
    const svg = await alice.client.storage
      .from(bucket)
      .upload(
        `${alice.id}/avatar-${Date.now()}.svg`,
        new Blob(["<svg/>"], { type: "image/svg+xml" }),
        {
          contentType: "image/svg+xml",
        },
      );
    expect(svg.error).not.toBeNull();

    const big = new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: "image/png" });
    const oversized = await alice.client.storage
      .from(bucket)
      .upload(`${alice.id}/avatar-${Date.now()}.png`, big, { contentType: "image/png" });
    expect(oversized.error).not.toBeNull();
  });

  it("won't let a profile point at someone else's image", async () => {
    const { error } = await bob.client
      .from("profiles")
      .update({ avatar_path: `${alice.id}/avatar-1.png` })
      .eq("id", bob.id);
    expect(error?.code).toBe("23514");
  });

  it("doesn't let users list other users' folders", async () => {
    const { data } = await bob.client.storage.from(bucket).list(alice.id);
    expect(data ?? []).toEqual([]);
  });
});
