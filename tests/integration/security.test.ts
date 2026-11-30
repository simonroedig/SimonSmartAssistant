/**
 * Security integration tests against a local Supabase stack (`supabase start`).
 *
 * They prove the guarantees the app relies on:
 *  - anonymous requests cannot read or write anything,
 *  - sign-ups are rejected unless the e-mail is allowlisted (auth hook),
 *  - every row is isolated per user by RLS,
 *  - triggers and constraints keep the data consistent.
 *
 * Run with: npm run test:integration
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { Database } from "../../src/lib/database.types";

const SUPABASE_URL = process.env.SUPABASE_TEST_URL ?? "http://127.0.0.1:54321";
const PUBLISHABLE_KEY = process.env.SUPABASE_TEST_PUBLISHABLE_KEY ?? "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH";
const MAILPIT_URL = process.env.SUPABASE_TEST_MAILPIT_URL ?? "http://127.0.0.1:54324";

type Client = SupabaseClient<Database>;

const TABLES = [
  "user_settings",
  "shopping_items",
  "shopping_history",
  "todos",
  "plan_blocks",
  "day_notes",
  "notes",
  "birthdays",
  "blocked_apps",
  "app_limits",
  "section_blocks",
  "note_categories",
  "media_titles",
  "mind_items",
  "work_sessions",
  "work_weeks",
  "briefings",
  "briefing_settings",
] as const;

/** The PIN the tests leave the vault of the e2e user (dev@example.com) with. */
const VAULT_PIN = "2468";

function newClient(headers: Record<string, string> = {}): Client {
  return createClient<Database>(SUPABASE_URL, PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers },
  });
}

/** The same user's session, sending an unlock of the vault along. */
async function withVaultToken(client: Client, token: string): Promise<Client> {
  const { data } = await client.auth.getSession();
  const unlocked = newClient({ "x-vault-token": token });
  await unlocked.auth.setSession({
    access_token: data.session!.access_token,
    refresh_token: data.session!.refresh_token,
  });
  return unlocked;
}

type VaultResult = { ok: boolean; reason?: string; token?: string; locked_until?: string | null };

async function latestCodeFor(email: string, after: number): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt++) {
    const res = await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
    const body = (await res.json()) as {
      messages: { ID: string; Created: string; Snippet: string }[];
    };
    const fresh = body.messages.find((m) => new Date(m.Created).getTime() >= after - 1000);
    if (fresh) {
      const match = fresh.Snippet.match(/\b(\d{8})\b/);
      if (match) return match[1];
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No sign-in code arrived for ${email}`);
}

async function signIn(email: string): Promise<{ client: Client; userId: string }> {
  const client = newClient();
  const requestedAt = Date.now();
  const { error } = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  if (error) throw error;
  const token = await latestCodeFor(email, requestedAt);
  const { data, error: verifyError } = await client.auth.verifyOtp({ email, token, type: "email" });
  if (verifyError) throw verifyError;
  return { client, userId: data.user!.id };
}

describe("database security", () => {
  let alice: { client: Client; userId: string };
  let bob: { client: Client; userId: string };

  beforeAll(async () => {
    alice = await signIn("dev@example.com");
    // Mailpit + OTP have a per-address send interval; a second address avoids it.
    bob = await signIn("dev2@example.com");

    // Start every run from a clean slate for both test users.
    for (const { client, userId } of [alice, bob]) {
      for (const table of TABLES) {
        await client.from(table).delete().eq("user_id", userId);
      }
    }
  }, 60_000);

  it("rejects sign-ups for e-mails that are not allowlisted", async () => {
    const { error } = await newClient().auth.signInWithOtp({
      email: `intruder-${Date.now()}@example.com`,
      options: { shouldCreateUser: true },
    });
    expect(error).not.toBeNull();
    expect(error?.status).toBe(403);
  });

  it("gives anonymous requests no access at all", async () => {
    const anon = newClient();
    for (const table of TABLES) {
      const { data, error } = await anon.from(table).select("*").limit(1);
      expect(data, table).toBeNull();
      expect(error?.code, table).toBe("42501");
    }
    const { error: insertError } = await anon.from("todos").insert({ title: "nope" });
    expect(insertError?.code).toBe("42501");
    const { error: rpcError } = await anon.rpc("vault_unlock", { pin: "0000" });
    expect(rpcError?.code).toBe("42501");
  });

  it("does not let clients call the auth hook directly", async () => {
    const { error } = await alice.client.rpc("hook_before_user_created", {
      event: { user: { email: "dev@example.com" } },
    });
    expect(error?.code).toBe("42501");
  });

  it("lets the keep-alive ping through for anonymous callers", async () => {
    const { data, error } = await newClient().rpc("keepalive");
    expect(error).toBeNull();
    expect(data).toBe(true);
  });

  it("isolates rows between users", async () => {
    const { data: todo, error } = await alice.client
      .from("todos")
      .insert({ title: "Alice's secret plan" })
      .select()
      .single();
    expect(error).toBeNull();
    expect(todo!.user_id).toBe(alice.userId);

    const { data: seenByBob } = await bob.client.from("todos").select("*");
    expect(seenByBob).toEqual([]);

    const { data: updated } = await bob.client.from("todos").update({ title: "hijacked" }).eq("id", todo!.id).select();
    expect(updated).toEqual([]);

    const { data: deleted } = await bob.client.from("todos").delete().eq("id", todo!.id).select();
    expect(deleted).toEqual([]);

    const { data: stillThere } = await alice.client.from("todos").select("title").eq("id", todo!.id).single();
    expect(stillThere?.title).toBe("Alice's secret plan");
  });

  it("refuses rows written on behalf of somebody else", async () => {
    const { error } = await bob.client.from("todos").insert({ title: "spoof", user_id: alice.userId });
    expect(error?.code).toBe("42501");

    const { data: own } = await bob.client.from("todos").insert({ title: "mine" }).select().single();
    const { error: moveError } = await bob.client.from("todos").update({ user_id: alice.userId }).eq("id", own!.id);
    expect(moveError?.code).toBe("42501");
  });

  it("only links planner blocks to the user's own todos", async () => {
    const { data: aliceTodo } = await alice.client.from("todos").insert({ title: "linked" }).select().single();

    const { error } = await bob.client.from("plan_blocks").insert({
      day: "2026-10-06",
      start_min: 540,
      end_min: 600,
      title: "steal link",
      todo_id: aliceTodo!.id,
    });
    expect(error?.code).toBe("23503");

    const { data: block, error: ownError } = await alice.client
      .from("plan_blocks")
      .insert({ day: "2026-10-06", start_min: 540, end_min: 600, title: "Work on it", todo_id: aliceTodo!.id })
      .select()
      .single();
    expect(ownError).toBeNull();

    await alice.client.from("todos").delete().eq("id", aliceTodo!.id);
    const { data: after } = await alice.client.from("plan_blocks").select("todo_id").eq("id", block!.id).single();
    expect(after?.todo_id).toBeNull();
  });

  it("validates planner time ranges", async () => {
    const { error } = await alice.client
      .from("plan_blocks")
      .insert({ day: "2026-10-06", start_min: 600, end_min: 600, title: "zero length" });
    expect(error?.code).toBe("23514");

    const { error: overflow } = await alice.client
      .from("plan_blocks")
      .insert({ day: "2026-10-06", start_min: 1400, end_min: 1500, title: "past midnight" });
    expect(overflow?.code).toBe("23514");
  });

  it("maintains timestamps and shopping suggestions", async () => {
    const { data: item } = await alice.client.from("shopping_items").insert({ name: " Hafermilch " }).select().single();
    expect(item!.checked_at).toBeNull();

    const { data: checked } = await alice.client
      .from("shopping_items")
      .update({ checked: true })
      .eq("id", item!.id)
      .select()
      .single();
    expect(checked!.checked_at).not.toBeNull();

    const { data: unchecked } = await alice.client
      .from("shopping_items")
      .update({ checked: false })
      .eq("id", item!.id)
      .select()
      .single();
    expect(unchecked!.checked_at).toBeNull();

    await alice.client.from("shopping_items").insert({ name: "hafermilch" });
    const { data: history } = await alice.client.from("shopping_history").select("*");
    expect(history).toHaveLength(1);
    expect(history![0]).toMatchObject({ name_key: "hafermilch", name: "hafermilch", use_count: 2 });

    const { data: bobHistory } = await bob.client.from("shopping_history").select("*");
    expect(bobHistory).toEqual([]);

    const { data: todo } = await alice.client.from("todos").insert({ title: "finish", done: true }).select().single();
    expect(todo!.done_at).not.toBeNull();
  });

  it("keeps settings private and validated", async () => {
    const { error } = await alice.client.from("user_settings").upsert({ user_id: alice.userId });
    expect(error).toBeNull();
    const { data: settings } = await alice.client.from("user_settings").select("*").single();
    expect(Array.isArray(settings!.sleep_schedule)).toBe(true);

    const { error: invalid } = await alice.client
      .from("user_settings")
      .update({ sleep_schedule: [{ wake: 420, bed: 1380 }] })
      .eq("user_id", alice.userId);
    expect(invalid?.code).toBe("23514");

    const { data: bobView } = await bob.client.from("user_settings").select("*").eq("user_id", alice.userId);
    expect(bobView).toEqual([]);
  });

  it("supports the upserts the app uses", async () => {
    await alice.client.from("user_settings").delete().eq("user_id", alice.userId);
    const { data: created, error } = await alice.client
      .from("user_settings")
      .upsert({ preferences: {} }, { onConflict: "user_id", ignoreDuplicates: true })
      .select()
      .maybeSingle();
    expect(error).toBeNull();
    expect(created?.user_id).toBe(alice.userId);

    const { data: again } = await alice.client
      .from("user_settings")
      .upsert({ preferences: {} }, { onConflict: "user_id", ignoreDuplicates: true })
      .select()
      .maybeSingle();
    expect(again).toBeNull();

    const first = await alice.client
      .from("day_notes")
      .upsert({ day: "2026-10-06", focus: "Ship it" }, { onConflict: "user_id,day" });
    expect(first.error).toBeNull();
    const second = await alice.client
      .from("day_notes")
      .upsert({ day: "2026-10-06", focus: "Ship it!" }, { onConflict: "user_id,day" });
    expect(second.error).toBeNull();
    const { data: notes } = await alice.client.from("day_notes").select("*");
    expect(notes).toHaveLength(1);
    expect(notes![0].focus).toBe("Ship it!");
  });

  it("keeps notes private to their owner and rejects empty notes", async () => {
    const { data: note, error } = await alice.client
      .from("notes")
      .insert({ body: "Door code 4711", pinned: true })
      .select()
      .single();
    expect(error).toBeNull();
    expect(note!.user_id).toBe(alice.userId);
    expect(note!.title).toBeNull();

    const { data: seenByBob } = await bob.client.from("notes").select("*");
    expect(seenByBob).toEqual([]);
    const { data: changedByBob } = await bob.client.from("notes").update({ body: "x" }).eq("id", note!.id).select();
    expect(changedByBob).toEqual([]);
    const { data: deletedByBob } = await bob.client.from("notes").delete().eq("id", note!.id).select();
    expect(deletedByBob).toEqual([]);

    const { error: spoofError } = await bob.client.from("notes").insert({ body: "spoof", user_id: alice.userId });
    expect(spoofError?.code).toBe("42501");

    const { error: emptyError } = await alice.client.from("notes").insert({ title: " ", body: "  " });
    expect(emptyError?.code).toBe("23514");
  });

  it("orders lists by position and stores long backlog texts", async () => {
    const text = `Renovate the hallway\n${"Details. ".repeat(200)}`;
    const { data: todo, error } = await alice.client.from("todos").insert({ title: text }).select().single();
    expect(error).toBeNull();
    expect(todo!.title).toBe(text);

    const { data: older } = await alice.client.from("todos").insert({ title: "older" }).select().single();
    const { data: newer } = await alice.client.from("todos").insert({ title: "newer" }).select().single();
    // New backlog items go to the top by default.
    expect(newer!.position).toBeLessThan(older!.position);

    const { data: milk } = await alice.client.from("shopping_items").insert({ name: "Milk" }).select().single();
    const { data: bread } = await alice.client.from("shopping_items").insert({ name: "Bread" }).select().single();
    // New shopping items go to the top by default too.
    expect(bread!.position).toBeLessThan(milk!.position);
  });

  it("keeps notes in the trash until they are deleted for good", async () => {
    const { data: note } = await alice.client.from("notes").insert({ body: "Old idea" }).select().single();
    expect(note!.deleted_at).toBeNull();
    const deletedAt = new Date().toISOString();
    const { data: trashed, error } = await alice.client
      .from("notes")
      .update({ deleted_at: deletedAt })
      .eq("id", note!.id)
      .select()
      .single();
    expect(error).toBeNull();
    expect(trashed!.deleted_at).not.toBeNull();
    // Bob can neither see nor restore it.
    const { data: restoredByBob } = await bob.client
      .from("notes")
      .update({ deleted_at: null })
      .eq("id", note!.id)
      .select();
    expect(restoredByBob).toEqual([]);
    const { error: deleteError } = await alice.client.from("notes").delete().eq("id", note!.id);
    expect(deleteError).toBeNull();
  });

  it("keeps blocked apps private and lets the app only add them, never unblock", async () => {
    // Rows can't be deleted by the app, so each run uses its own package names.
    const run = Date.now();
    const pkg = `com.example.blocked${run}`;
    const { data: row, error } = await alice.client
      .from("blocked_apps")
      .insert({ package: pkg, label: "Blocked" })
      .select()
      .single();
    expect(error).toBeNull();
    expect(row!.user_id).toBe(alice.userId);

    // Unblocking from the app isn't possible: no update or delete (only in the dashboard).
    const { error: updateError } = await alice.client.from("blocked_apps").update({ label: "x" }).eq("id", row!.id);
    expect(updateError?.code).toBe("42501");
    const { error: deleteError } = await alice.client.from("blocked_apps").delete().eq("id", row!.id);
    expect(deleteError?.code).toBe("42501");
    const { data: still } = await alice.client.from("blocked_apps").select("package").eq("id", row!.id);
    expect(still).toEqual([{ package: pkg }]);

    // Private, no spoofing, no duplicates, only package names.
    const { data: seenByBob } = await bob.client.from("blocked_apps").select("*").eq("id", row!.id);
    expect(seenByBob).toEqual([]);
    const { error: spoofError } = await bob.client
      .from("blocked_apps")
      .insert({ package: `com.example.spoof${run}`, user_id: alice.userId });
    expect(spoofError?.code).toBe("42501");
    const { error: duplicate } = await alice.client.from("blocked_apps").insert({ package: pkg });
    expect(duplicate?.code).toBe("23505");
    const { error: invalid } = await alice.client.from("blocked_apps").insert({ package: "not a package" });
    expect(invalid?.code).toBe("23514");
  });

  it("keeps time limits private and only stores well-formed ones", async () => {
    const apps = [{ package: "com.example.feed", label: "Feed" }];
    const steps = [
      { after: 20, action: "warn" },
      { after: 40, action: "wait", wait: 5 },
    ];
    const { data: row, error } = await alice.client
      .from("app_limits")
      .insert({ apps, steps, repeat_every: 20 })
      .select()
      .single();
    expect(error).toBeNull();
    expect(row!.user_id).toBe(alice.userId);
    expect(row!.counting).toBe("day");

    const { data: seenByBob } = await bob.client.from("app_limits").select("*").eq("id", row!.id);
    expect(seenByBob).toEqual([]);
    const { data: changedByBob } = await bob.client
      .from("app_limits")
      .update({ enabled: false })
      .eq("id", row!.id)
      .select();
    expect(changedByBob).toEqual([]);
    const { error: spoofError } = await bob.client.from("app_limits").insert({ apps, steps, user_id: alice.userId });
    expect(spoofError?.code).toBe("42501");

    for (const bad of [
      { apps: [], steps },
      { apps: [{ package: "not a package" }], steps },
      { apps: [{ label: "No package" }], steps },
      { apps, steps: [] },
      { apps, steps: [{ after: 0, action: "warn" }] },
      { apps, steps: [{ after: 20, action: "explode" }] },
      { apps, steps: [{ after: 20, action: "wait" }] },
      { apps, steps: [{ after: "20", action: "warn" }] },
      { apps, steps, counting: "week" },
      { apps, steps, repeat_every: 0 },
    ]) {
      const { error: invalid } = await alice.client.from("app_limits").insert(bad as never); // (deliberately malformed)
      expect(invalid?.code, JSON.stringify(bad)).toBe("23514");
    }

    const { error: deleteError } = await alice.client.from("app_limits").delete().eq("id", row!.id);
    expect(deleteError).toBeNull();
  });

  it("keeps blocked sections private and only stores markers, never screen content", async () => {
    const good = { package: "com.example.feed", name: "Reels", markers: ["id:reel_feed", "sel:Reels", "txt:For you"] };
    const { data: row, error } = await alice.client.from("section_blocks").insert(good).select().single();
    expect(error).toBeNull();
    expect(row!.user_id).toBe(alice.userId);
    expect(row!.action).toBe("home");

    const { data: seenByBob } = await bob.client.from("section_blocks").select("*").eq("id", row!.id);
    expect(seenByBob).toEqual([]);
    const { data: changedByBob } = await bob.client
      .from("section_blocks")
      .update({ enabled: false })
      .eq("id", row!.id)
      .select();
    expect(changedByBob).toEqual([]);
    const { error: spoofError } = await bob.client.from("section_blocks").insert({ ...good, user_id: alice.userId });
    expect(spoofError?.code).toBe("42501");

    for (const bad of [
      { ...good, markers: [] },
      { ...good, markers: ["Hello from a chat"] },
      { ...good, markers: ["sel:two\nlines"] },
      { ...good, markers: [`id:${"x".repeat(200)}`] },
      { ...good, markers: [42] },
      { ...good, package: "not a package" },
      { ...good, name: "" },
      { ...good, action: "explode" },
    ]) {
      const { error: invalid } = await alice.client.from("section_blocks").insert(bad as never); // (deliberately malformed)
      expect(invalid?.code, JSON.stringify(bad)).toBe("23514");
    }

    const { error: deleteError } = await alice.client.from("section_blocks").delete().eq("id", row!.id);
    expect(deleteError).toBeNull();
  });

  it("keeps note categories private and only links notes to the user's own", async () => {
    const { data: work, error } = await alice.client
      .from("note_categories")
      .insert({ name: "Work", color: "sky" })
      .select()
      .single();
    expect(error).toBeNull();
    expect(work!.user_id).toBe(alice.userId);

    const { data: seenByBob } = await bob.client.from("note_categories").select("*");
    expect(seenByBob).toEqual([]);
    const { data: changedByBob } = await bob.client
      .from("note_categories")
      .update({ name: "x" })
      .eq("id", work!.id)
      .select();
    expect(changedByBob).toEqual([]);
    const { error: spoofError } = await bob.client
      .from("note_categories")
      .insert({ name: "spoof", user_id: alice.userId });
    expect(spoofError?.code).toBe("42501");
    // Only the shared palette's colours (the old "accent" and "amber" are gone).
    const invalidCategories: { name: string; color?: string }[] = [
      { name: " " },
      { name: "Colour", color: "neon" },
      { name: "Old violet", color: "accent" },
      { name: "Old amber", color: "amber" },
    ];
    for (const bad of invalidCategories) {
      const { error: invalid } = await alice.client.from("note_categories").insert(bad);
      expect(invalid?.code, bad.name).toBe("23514");
    }

    // Notes point to own categories only; deleting a category keeps its notes.
    const { data: note } = await alice.client
      .from("notes")
      .insert({ body: "Quarterly report", category_id: work!.id })
      .select()
      .single();
    expect(note!.category_id).toBe(work!.id);
    const { error: foreign } = await bob.client.from("notes").insert({ body: "sneaky", category_id: work!.id });
    expect(foreign?.code).toBe("23503");
    await alice.client.from("note_categories").delete().eq("id", work!.id);
    const { data: kept } = await alice.client.from("notes").select("category_id").eq("id", note!.id).single();
    expect(kept).toEqual({ category_id: null });
  });

  it("keeps vault notes behind the PIN", async () => {
    // Just signed in with a code, so the PIN can be (re)set without the old one.
    const { data: set } = await alice.client.rpc("vault_set_pin", { new_pin: VAULT_PIN });
    expect(set).toEqual({ ok: true });
    const { data: status } = await alice.client.rpc("vault_status");
    expect(status).toMatchObject({ has_pin: true });

    // A note goes into the vault without opening it – and is gone from sight.
    const id = crypto.randomUUID();
    const { error } = await alice.client.from("notes").insert({ id, body: "Safe code 1234", vault: true });
    expect(error).toBeNull();
    const { data: hidden } = await alice.client.from("notes").select("*").eq("id", id);
    expect(hidden).toEqual([]);
    await alice.client.from("notes").update({ body: "changed" }).eq("id", id);

    const { data: wrong } = await alice.client.rpc("vault_unlock", { pin: "0000" });
    expect((wrong as VaultResult).ok).toBe(false);
    expect((wrong as VaultResult).reason).toBe("wrong");

    const { data: open } = await alice.client.rpc("vault_unlock", { pin: VAULT_PIN });
    const token = (open as VaultResult).token!;
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    const unlocked = await withVaultToken(alice.client, token);
    const { data: seen } = await unlocked.from("notes").select("body").eq("id", id);
    expect(seen).toEqual([{ body: "Safe code 1234" }]);
    const { error: editError } = await unlocked.from("notes").update({ body: "Safe code 5678" }).eq("id", id);
    expect(editError).toBeNull();

    // The token is only good for its own user, and made-up ones open nothing.
    const bobWithToken = await withVaultToken(bob.client, token);
    const { data: seenByBob } = await bobWithToken.from("notes").select("*").eq("id", id);
    expect(seenByBob).toEqual([]);
    const guessed = await withVaultToken(alice.client, "0".repeat(64));
    const { data: seenByGuess } = await guessed.from("notes").select("*").eq("id", id);
    expect(seenByGuess).toEqual([]);

    // Changing the PIN needs the current one (when not just signed in, see above).
    const { data: badChange } = await alice.client.rpc("vault_set_pin", { new_pin: "1111", current_pin: "9999" });
    expect((badChange as VaultResult).reason).toBe("wrong");
    const { data: change } = await alice.client.rpc("vault_set_pin", { new_pin: VAULT_PIN, current_pin: VAULT_PIN });
    expect(change).toEqual({ ok: true });
    // …and locks the vault everywhere.
    const { data: afterChange } = await unlocked.from("notes").select("*").eq("id", id);
    expect(afterChange).toEqual([]);
  });

  it("moves a note into the locked vault only through move_note_to_vault", async () => {
    const { data: note } = await alice.client.from("notes").insert({ body: "Wi-Fi code" }).select().single();
    // A plain update would hide the row from its own user while locked – refused.
    const { error: plain } = await alice.client.from("notes").update({ vault: true }).eq("id", note!.id);
    expect(plain?.code).toBe("42501");
    // Somebody else can't move it; its owner can.
    const { data: byBob } = await bob.client.rpc("move_note_to_vault", { note_id: note!.id });
    expect(byBob).toBe(false);
    const { data: moved } = await alice.client.rpc("move_note_to_vault", { note_id: note!.id });
    expect(moved).toBe(true);
    const { data: gone } = await alice.client.from("notes").select("*").eq("id", note!.id);
    expect(gone).toEqual([]);
  });

  it("locks the vault for a while after five wrong PINs", async () => {
    await bob.client.rpc("vault_set_pin", { new_pin: "1357" });
    let last: VaultResult | null = null;
    for (let i = 0; i < 5; i++) {
      const { data } = await bob.client.rpc("vault_unlock", { pin: "0000" });
      last = data as VaultResult;
    }
    expect(last!.locked_until).toBeTruthy();
    const { data: locked } = await bob.client.rpc("vault_unlock", { pin: "1357" });
    expect((locked as VaultResult).reason).toBe("locked");
    const { data: tooShort } = await bob.client.rpc("vault_set_pin", { new_pin: "12" });
    expect((tooShort as VaultResult).reason).toBe("invalid");
  });

  it("keeps birthdays private and only accepts real dates", async () => {
    const { data: anna, error } = await alice.client
      .from("birthdays")
      .insert({ name: "Anna", day: 14, month: 3, year: 1990 })
      .select()
      .single();
    expect(error).toBeNull();
    expect(anna!.user_id).toBe(alice.userId);
    const { data: noYear } = await alice.client
      .from("birthdays")
      .insert({ name: "Leap", day: 29, month: 2 })
      .select()
      .single();
    expect(noYear!.year).toBeNull();

    const { data: seenByBob } = await bob.client.from("birthdays").select("*");
    expect(seenByBob).toEqual([]);
    const { data: changedByBob } = await bob.client.from("birthdays").update({ name: "x" }).eq("id", anna!.id).select();
    expect(changedByBob).toEqual([]);
    const { data: deletedByBob } = await bob.client.from("birthdays").delete().eq("id", anna!.id).select();
    expect(deletedByBob).toEqual([]);
    const { error: spoofError } = await bob.client
      .from("birthdays")
      .insert({ name: "spoof", day: 1, month: 1, user_id: alice.userId });
    expect(spoofError?.code).toBe("42501");

    const invalidDates: { name: string; day: number; month: number; year?: number }[] = [
      { name: "April", day: 31, month: 4 },
      { name: "No leap", day: 29, month: 2, year: 2001 },
      { name: "Month", day: 1, month: 13 },
      { name: " ", day: 1, month: 1 },
    ];
    for (const bad of invalidDates) {
      const { error: invalid } = await alice.client.from("birthdays").insert(bad);
      expect(invalid?.code, bad.name).toBe("23514");
    }
  });
  it("keeps My Media private and only stores web links", async () => {
    const source = { label: "Stream", url: "https://example.com/show/season/{season}/episode/{episode}" };
    const { data: show, error } = await alice.client
      .from("media_titles")
      .insert({ kind: "series", title: "Bob's Burgers", tvmaze_id: 107, sources: [source], watched_episodes: ["1:1"] })
      .select()
      .single();
    expect(error).toBeNull();
    expect(show!.user_id).toBe(alice.userId);

    // Nobody else sees, changes or spoofs it.
    const { data: seenByBob } = await bob.client.from("media_titles").select("*").eq("id", show!.id);
    expect(seenByBob).toEqual([]);
    const { data: changedByBob } = await bob.client
      .from("media_titles")
      .update({ title: "Hijacked" })
      .eq("id", show!.id)
      .select();
    expect(changedByBob).toEqual([]);
    const { error: spoofError } = await bob.client
      .from("media_titles")
      .insert({ kind: "movie", title: "Spoof", user_id: alice.userId });
    expect(spoofError?.code).toBe("42501");

    // Links must be web links (nothing a click could run), and the kind must be known.
    const invalidRows: Database["public"]["Tables"]["media_titles"]["Insert"][] = [
      { kind: "series", title: "x", sources: [{ label: "x", url: "javascript:alert(1)" }] },
      { kind: "series", title: "x", sources: [{ label: "no link" }] },
      { kind: "movie", title: "x", poster_url: "http://insecure.example/poster.jpg" },
      { kind: "podcast", title: "x" },
    ];
    for (const bad of invalidRows) {
      const { error: invalid } = await alice.client.from("media_titles").insert(bad);
      expect(invalid?.code, JSON.stringify(bad)).toBe("23514");
    }

    const { error: deleteError } = await alice.client.from("media_titles").delete().eq("id", show!.id);
    expect(deleteError).toBeNull();
  });

  it("keeps Mind's cards and videos private and only stores web links", async () => {
    const { data: card, error } = await alice.client
      .from("mind_items")
      .insert({ kind: "card", title: "Fun", body: "Do it for fun." })
      .select()
      .single();
    expect(error).toBeNull();
    expect(card!.user_id).toBe(alice.userId);

    // Cards are numbered per person, one after the other; videos aren't.
    const { data: more } = await alice.client
      .from("mind_items")
      .insert(
        [
          { kind: "card", body: "Next" },
          { kind: "video", url: "https://youtu.be/abcDEF12345" },
          { kind: "card", body: "And next" },
        ],
        { defaultToNull: false },
      )
      .select();
    expect(more!.map((m) => m.number)).toEqual([card!.number! + 1, null, card!.number! + 2]);
    const { data: bobs } = await bob.client.from("mind_items").insert({ kind: "card", body: "Mine" }).select().single();
    const { count: bobCards } = await bob.client
      .from("mind_items")
      .select("*", { count: "exact", head: true })
      .eq("kind", "card");
    expect(bobs!.number).toBeLessThanOrEqual(bobCards!);
    await alice.client
      .from("mind_items")
      .delete()
      .in(
        "id",
        more!.map((m) => m.id),
      );
    await bob.client.from("mind_items").delete().eq("id", bobs!.id);

    const { data: seenByBob } = await bob.client.from("mind_items").select("*").eq("id", card!.id);
    expect(seenByBob).toEqual([]);
    const { data: changedByBob } = await bob.client
      .from("mind_items")
      .update({ body: "Hijacked" })
      .eq("id", card!.id)
      .select();
    expect(changedByBob).toEqual([]);
    const { error: spoofError } = await bob.client
      .from("mind_items")
      .insert({ kind: "card", body: "Spoof", user_id: alice.userId });
    expect(spoofError?.code).toBe("42501");

    const invalidRows: Database["public"]["Tables"]["mind_items"]["Insert"][] = [
      { kind: "video", url: "javascript:alert(1)" },
      { kind: "video" },
      { kind: "card", body: "   " },
      { kind: "quote", body: "x" },
    ];
    for (const bad of invalidRows) {
      const { error: invalid } = await alice.client.from("mind_items").insert(bad);
      expect(invalid?.code, JSON.stringify(bad)).toBe("23514");
    }

    const { error: deleteError } = await alice.client.from("mind_items").delete().eq("id", card!.id);
    expect(deleteError).toBeNull();
  });

  it("keeps work time private, clocked in once at most, and stretches sensible", async () => {
    await alice.client.from("work_sessions").delete().not("id", "is", null);
    const { data: open, error } = await alice.client
      .from("work_sessions")
      .insert({ started_at: "2026-12-01T08:00:00Z" })
      .select()
      .single();
    expect(error).toBeNull();
    expect(open!.user_id).toBe(alice.userId);
    // A second running stretch: refused.
    const { error: twice } = await alice.client.from("work_sessions").insert({ started_at: "2026-12-01T09:00:00Z" });
    expect(twice?.code).toBe("23505");

    const { data: seenByBob } = await bob.client.from("work_sessions").select("*").eq("id", open!.id);
    expect(seenByBob).toEqual([]);
    const { data: changedByBob } = await bob.client
      .from("work_sessions")
      .update({ ended_at: "2026-12-01T09:00:00Z" })
      .eq("id", open!.id)
      .select();
    expect(changedByBob).toEqual([]);
    const { error: spoofError } = await bob.client
      .from("work_sessions")
      .insert({ started_at: "2026-12-01T08:00:00Z", user_id: alice.userId });
    expect(spoofError?.code).toBe("42501");

    const invalidRows: Database["public"]["Tables"]["work_sessions"]["Insert"][] = [
      { started_at: "2026-12-01T08:00:00Z", ended_at: "2026-12-01T07:00:00Z" },
      { started_at: "2026-12-01T08:00:00Z", ended_at: "2026-12-02T09:00:00Z" },
      { started_at: "2026-12-01T08:00:00Z", ended_at: "2026-12-01T09:00:00Z", break_minutes: -5 },
    ];
    for (const bad of invalidRows) {
      const { error: invalid } = await alice.client.from("work_sessions").insert(bad);
      expect(invalid?.code, JSON.stringify(bad)).toBe("23514");
    }
    await alice.client.from("work_sessions").delete().eq("id", open!.id);

    // A week's own target: on its Monday, once per week and person.
    const { data: week, error: weekError } = await alice.client
      .from("work_weeks")
      .insert({ week: "2026-11-30", target_minutes: 32 * 60 })
      .select()
      .single();
    expect(weekError).toBeNull();
    const { error: again } = await alice.client.from("work_weeks").insert({ week: "2026-11-30", target_minutes: 60 });
    expect(again?.code).toBe("23505");
    const { error: tuesday } = await alice.client.from("work_weeks").insert({ week: "2026-12-01", target_minutes: 60 });
    expect(tuesday?.code).toBe("23514");
    const { data: weekByBob } = await bob.client.from("work_weeks").select("*").eq("id", week!.id);
    expect(weekByBob).toEqual([]);
    await alice.client.from("work_weeks").delete().eq("id", week!.id);
  });

  it("lets a briefing key only read the prompt and hand in briefings – for its own user", async () => {
    // Signed in: a key, shown once. Anonymous callers can't make one.
    const { data: key, error } = await alice.client.rpc("briefing_new_key");
    expect(error).toBeNull();
    expect(key).toMatch(/^brf_[0-9a-f]{48}$/);
    const { data: bobKey } = await bob.client.rpc("briefing_new_key");
    expect((await newClient().rpc("briefing_new_key")).error?.code).toBe("42501");

    // Without a key, or with a wrong one: nothing.
    const anon = newClient();
    expect((await anon.rpc("briefing_prompt")).error?.code).toBe("28000");
    expect((await anon.rpc("briefing_post", { content: "x", key: "brf_wrong" })).error?.code).toBe("28000");

    // With the key – in the header, as the scheduled task's environment sends it.
    const task = newClient({ "x-briefing-key": key! });
    const { data: prompt } = await task.rpc("briefing_prompt");
    expect(prompt).toContain("{{DATUM}}");
    const { data: id, error: postError } = await task.rpc("briefing_post", {
      content: "## Heute\n- Punkt",
      prompt: "p",
    });
    expect(postError).toBeNull();

    // It is Alice's – not Bob's – and the key reads nothing else.
    const { data: mine } = await alice.client.from("briefings").select("status, content, prompt").eq("id", id!);
    expect(mine).toEqual([{ status: "ok", content: "## Heute\n- Punkt", prompt: "p" }]);
    expect((await bob.client.from("briefings").select("id").eq("id", id!)).data).toEqual([]);
    expect((await task.from("briefings").select("*")).error?.code).toBe("42501");
    expect((await task.from("notes").select("*")).error?.code).toBe("42501");

    // A failed run is noted as one; an empty briefing isn't taken.
    const { data: failed } = await task.rpc("briefing_post", { failed: "Usage limit reached" });
    const { data: failedRow } = await alice.client.from("briefings").select("status, error").eq("id", failed!).single();
    expect(failedRow).toEqual({ status: "error", error: "Usage limit reached" });
    expect((await task.rpc("briefing_post", { content: "  " })).error?.code).toBe("22023");

    // The app marks briefings read, but can't write or change one.
    const { error: readError } = await alice.client
      .from("briefings")
      .update({ read_at: new Date().toISOString() })
      .eq("id", id!);
    expect(readError).toBeNull();
    expect((await alice.client.from("briefings").update({ content: "fake" }).eq("id", id!)).error?.code).toBe("42501");
    expect((await alice.client.from("briefings").insert({ content: "fake" })).error?.code).toBe("42501");

    // The prompt is the user's to change; when the key was made is not.
    const { data: settings } = await alice.client.from("briefing_settings").select("key_created_at").single();
    expect(settings?.key_created_at).not.toBeNull();
    expect(
      (await alice.client.from("briefing_settings").update({ key_created_at: null }).eq("user_id", alice.userId)).error
        ?.code,
    ).toBe("42501");

    // Bob's key writes Bob's; a new key retires the old one.
    const { data: bobsId } = await newClient({ "x-briefing-key": bobKey! }).rpc("briefing_post", { content: "Bob" });
    expect((await bob.client.from("briefings").select("id").eq("id", bobsId!)).data).toHaveLength(1);
    expect((await alice.client.from("briefings").select("id").eq("id", bobsId!)).data).toEqual([]);
    await alice.client.rpc("briefing_new_key");
    expect((await task.rpc("briefing_prompt")).error?.code).toBe("28000");
  });

  it("runs the scheduled task's script: today's prompt, then the briefing handed in", async () => {
    const { data: key } = await alice.client.rpc("briefing_new_key");
    await alice.client
      .from("briefing_settings")
      .update({ prompt: "Heute ist {{WOCHENTAG}}, der {{DATUM}}. Schreib ein Briefing." })
      .eq("user_id", alice.userId);
    const dir = mkdtempSync(join(tmpdir(), "briefing-"));
    const run = (...args: string[]) =>
      execFileSync("node", ["scripts/briefing.mjs", ...args], {
        encoding: "utf8",
        env: {
          ...process.env,
          TMPDIR: dir,
          BRIEFING_SUPABASE_URL: SUPABASE_URL,
          BRIEFING_SUPABASE_KEY: PUBLISHABLE_KEY,
          BRIEFING_KEY: key!,
        },
      });

    const instructions = run("prompt");
    expect(instructions).toMatch(/^Heute ist \p{L}+, der \d{1,2}\. \p{L}+ \d{4}\. Schreib ein Briefing\./u);
    expect(instructions).toContain(`node scripts/briefing.mjs publish ${join(dir, "briefing.md")}`);

    writeFileSync(join(dir, "briefing.md"), "## 🔥 Heute wichtig\n- Etwas Neues [Quelle](https://example.com)\n");
    expect(run("publish", join(dir, "briefing.md"))).toContain("handed in");
    const { data: latest } = await alice.client
      .from("briefings")
      .select("status, content, prompt")
      .order("created_at", { ascending: false })
      .limit(1)
      .single();
    expect(latest?.status).toBe("ok");
    expect(latest?.content).toBe("## 🔥 Heute wichtig\n- Etwas Neues [Quelle](https://example.com)");
    // The prompt as it was sent, date filled in.
    expect(latest?.prompt).toMatch(/^Heute ist \p{L}+, der /u);

    expect(run("fail", "Search didn't work")).toContain("couldn't be made");
    // A wrong key says what to do.
    expect(() =>
      execFileSync("node", ["scripts/briefing.mjs", "prompt"], {
        encoding: "utf8",
        stdio: "pipe",
        env: {
          ...process.env,
          BRIEFING_SUPABASE_URL: SUPABASE_URL,
          BRIEFING_SUPABASE_KEY: PUBLISHABLE_KEY,
          BRIEFING_KEY: "brf_nope",
        },
      }),
    ).toThrow(/briefing key is missing or wrong/);

    // Clean up: no briefings left over.
    await alice.client.from("briefings").delete().eq("user_id", alice.userId);
  });
});
