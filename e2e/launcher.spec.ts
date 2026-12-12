import { expect, type Page, test } from "@playwright/test";
import { mockWeather } from "./helpers";

type Sent = { type: string; [key: string]: unknown };

/** Pretends to be the Android launcher app: answers like its bridge and records what the page asks. */
async function fakeLauncher(
  page: Page,
  extraApps: { id: string; label: string; package: string; shortcut?: boolean }[] = [],
) {
  await page.addInitScript((extra) => {
    const icon = (color: string) =>
      `data:image/svg+xml,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" rx="3" fill="${color}"/></svg>`,
      )}`;
    const listeners: ((event: { data: string }) => void)[] = [];
    const sent: unknown[] = [];
    const w = window as unknown as Record<string, unknown>;
    w.__launcherSent = sent;
    w.__launcherEmit = (event: unknown) => listeners.forEach((l) => l({ data: JSON.stringify(event) }));
    // Blocked apps live natively; across a navigation in the test, keep them in localStorage.
    w.__blocked = JSON.parse(localStorage.getItem("__blocked") ?? "[]");
    w.SmartLauncher = {
      postMessage(raw: string) {
        const message = JSON.parse(raw);
        sent.push(message);
        if (message.type === "setBlockedApps") {
          w.__blocked = message.packages;
          localStorage.setItem("__blocked", JSON.stringify(message.packages));
        }
        const answer =
          message.type === "hello"
            ? { version: 3, versionName: "1.3", features: ["recent", "appfilter", "applimits", "sections", "battery"] }
            : message.type === "battery"
              ? ((w.__battery as object) ?? { level: 80, charging: false })
              : message.type === "appFilter"
                ? { enabled: w.__filterOn === true, blocked: (w.__blocked as string[]) ?? [] }
                : message.type === "capturedScreen"
                  ? { capturing: false, text: w.__captured ?? "" }
                  : message.type === "recent"
                    ? w.__usageAllowed
                      ? { allowed: true, apps: ["com.whatsapp", "de.bank", "com.android.systemui"] }
                      : { allowed: false, apps: [] }
                    : message.type === "apps"
                      ? {
                          apps: [
                            { id: "w|0", label: "WhatsApp", package: "com.whatsapp", icon: icon("#25d366") },
                            { id: "f|0", label: "Firefox", package: "org.mozilla.firefox", icon: icon("#ff7139") },
                            { id: "b|0", label: "Bank", package: "de.bank", icon: icon("#1d4ed8") },
                            ...extra.map((app) => ({ ...app, icon: icon("#7d4698") })),
                          ],
                        }
                      : { ok: true };
        setTimeout(() => listeners.forEach((l) => l({ data: JSON.stringify({ ...answer, id: message.id }) })), 5);
      },
      addEventListener(_type: string, listener: (event: { data: string }) => void) {
        listeners.push(listener);
      },
    };
  }, extraApps);
}

const sent = (page: Page) => page.evaluate(() => (window as unknown as { __launcherSent: Sent[] }).__launcherSent);

test.beforeEach(async ({ page }) => {
  await mockWeather(page);
  await page.setViewportSize({ width: 390, height: 844 });
});

test("launcher: Home switches to the apps; open, search and come back with the home button", async ({ page }) => {
  await fakeLauncher(page);
  await page.goto("/");
  const tabs = page.getByRole("navigation", { name: "Main" }).last();

  // The status bar gets the dashboard's colours.
  await expect.poll(async () => (await sent(page)).find((m) => m.type === "theme")?.color).toBeTruthy();

  // Home → apps, and the tab now says "Apps".
  await tabs.getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/apps$/);
  await expect(tabs.getByRole("link", { name: "Apps" })).toHaveAttribute("aria-current", "page");
  const apps = page.getByRole("list", { name: "Apps" });
  // Calm: no wall of icons – typing finds an app, all apps A–Z are a level deeper.
  await expect(page.getByText("Type to find an app")).toBeVisible();
  await expect(apps).toHaveCount(0);
  await page.getByRole("button", { name: "All apps A–Z" }).click();
  await expect(apps.getByRole("button")).toHaveText(["Bank", "Firefox", "WhatsApp"]);
  await expect(page.getByRole("switch", { name: "Work apps" })).toHaveCount(0);
  // Back: the arrow, or the back gesture – still in the apps.
  await page.getByRole("button", { name: "Back to apps" }).click();
  await expect(page.getByText("Type to find an app")).toBeVisible();
  await page.getByRole("button", { name: "All apps A–Z" }).click();
  await expect(apps).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/apps$/);
  await expect(page.getByRole("button", { name: "All apps A–Z" })).toBeVisible();
  // While the keyboard is up it steps aside – and comes back once it's down, even with the
  // field still focused (Android's back only closes the keyboard). The phone's keyboard
  // shortens the viewport: here the page's flag for it is set by hand.
  await page.getByLabel("Search apps or the web").focus();
  await page.evaluate(() => document.documentElement.setAttribute("data-keyboard", ""));
  await expect(page.getByRole("button", { name: "All apps A–Z" })).toBeHidden();
  await page.evaluate(() => document.documentElement.removeAttribute("data-keyboard"));
  await expect(page.getByRole("button", { name: "All apps A–Z" })).toBeVisible();
  await expect(page.getByLabel("Search apps or the web")).toBeFocused();
  await page.getByLabel("Search apps or the web").blur();
  // The search sits above the floating tab bar, never behind it.
  const field = (await page.getByLabel("Search apps or the web").boundingBox())!;
  expect(field.y + field.height).toBeLessThanOrEqual((await tabs.boundingBox())!.y);

  // Search results start at the bottom right, next to the thumb.
  await page.getByLabel("Search apps or the web").fill("a");
  await expect(apps.getByRole("button")).toHaveText(["Bank", "WhatsApp"]);
  const bank = (await apps.getByRole("button", { name: "Bank" }).boundingBox())!;
  const whatsapp = (await apps.getByRole("button", { name: "WhatsApp" }).boundingBox())!;
  expect(bank.x).toBeGreaterThan(whatsapp.x);

  // Filter and open an app: the tap doesn't take the focus from the search (on a phone
  // that would close the keyboard first and swallow the tap).
  await page.getByLabel("Search apps or the web").fill("wha");
  await page.evaluate(() =>
    document.addEventListener("mousedown", (e) => {
      (window as unknown as { __kept: boolean }).__kept = e.defaultPrevented;
    }),
  );
  await expect(apps.getByRole("button")).toHaveText(["WhatsApp"]);
  await apps.getByRole("button", { name: "WhatsApp" }).click();
  await expect.poll(async () => (await sent(page)).find((m) => m.type === "launch")?.app).toBe("w|0");
  await expect(page.getByLabel("Search apps or the web")).toHaveValue("");
  expect(await page.evaluate(() => (window as unknown as { __kept: boolean }).__kept)).toBe(true);
  // Afterwards the keyboard goes away.
  await expect(page.getByLabel("Search apps or the web")).not.toBeFocused();

  // Enter searches the web (in the default browser).
  await page.getByLabel("Search apps or the web").fill("Wetter München");
  await page.getByLabel("Search apps or the web").press("Enter");
  await expect.poll(async () => (await sent(page)).find((m) => m.type === "search")?.query).toBe("Wetter München");

  // Home stays switched to the apps: away to another section and back lands in the apps again.
  await tabs.getByRole("link", { name: "Shop", exact: true }).click();
  await expect(page).toHaveURL(/\/shopping$/);
  await expect(tabs.getByRole("link", { name: "Apps" })).toBeVisible();
  await tabs.getByRole("link", { name: "Apps" }).click();
  await expect(page).toHaveURL(/\/apps$/);

  // The apps are a second home: back from a section leads there first, then home.
  await tabs.getByRole("link", { name: "Notes" }).click();
  await expect(page).toHaveURL(/\/notes$/);
  await tabs.getByRole("link", { name: "Backlog" }).click();
  await expect(page).toHaveURL(/\/todos$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/apps$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await tabs.getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/apps$/);

  // The phone's home button opens the chosen view, too.
  await tabs.getByRole("link", { name: "Planner" }).click();
  await expect(page).toHaveURL(/\/planner$/);
  await page.evaluate(() =>
    (window as unknown as { __launcherEmit: (e: unknown) => void }).__launcherEmit({ type: "home" }),
  );
  await expect(page).toHaveURL(/\/apps$/);
  // Back from another app, though, everything stays where it was.
  await tabs.getByRole("link", { name: "Planner" }).click();
  await expect(page).toHaveURL(/\/planner$/);
  await page.evaluate(() =>
    (window as unknown as { __launcherEmit: (e: unknown) => void }).__launcherEmit({ type: "home", returning: true }),
  );
  await page.waitForTimeout(400);
  await expect(page).toHaveURL(/\/planner$/);
  await tabs.getByRole("link", { name: "Apps" }).click();
  await expect(page).toHaveURL(/\/apps$/);

  // Tapping it on the apps flips back to the home screen – and that sticks the same way.
  await tabs.getByRole("link", { name: "Apps" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(tabs.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  await tabs.getByRole("link", { name: "Notes" }).click();
  await expect(page).toHaveURL(/\/notes$/);
  await tabs.getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/$/);

  // Web search right from the home screen; the X empties the field, like in Apps.
  const web = page.getByLabel("Search the web");
  await web.fill("Something else");
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(web).toHaveValue("");
  await expect(page.getByRole("button", { name: "Clear" })).toHaveCount(0);
  await web.fill("Feiertage Bayern");
  await page.getByRole("button", { name: "Search in your browser" }).click();
  await expect
    .poll(async () => (await sent(page)).filter((m) => m.type === "search").map((m) => m.query))
    .toContain("Feiertage Bayern");
});

test("launcher: the apps used last, in a strip above the search", async ({ page }) => {
  await fakeLauncher(page);
  await page.goto("/apps");
  await expect(page.getByRole("button", { name: "Search the web" })).toBeVisible();
  // On from the start, simply there – no extra button next to the search.
  const strip = page.getByRole("region", { name: "Recent apps" });
  await expect(strip).toBeVisible();
  await expect(page.getByRole("button", { name: "Recent apps" })).toHaveCount(0);

  // First the system's permission is needed.
  await strip.getByRole("button", { name: "Allow" }).click();
  await expect.poll(async () => (await sent(page)).some((m) => m.type === "usageAccess")).toBe(true);

  // Allowed and back in the launcher: newest on the right, what isn't an app left out.
  await page.evaluate(() => {
    (window as unknown as { __usageAllowed: boolean }).__usageAllowed = true;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const recent = strip.getByRole("list", { name: "Recent apps" }).getByRole("button");
  await expect(recent).toHaveText(["WhatsApp", "Bank"]);
  const whatsapp = (await recent.nth(0).boundingBox())!;
  const bank = (await recent.nth(1).boundingBox())!;
  expect(whatsapp.x).toBeGreaterThan(bank.x);
  // Just above the search, at the bottom.
  const search = (await page.getByRole("search").boundingBox())!;
  const box = (await strip.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(search.y);
  expect(search.y - (box.y + box.height)).toBeLessThan(16);

  await recent.nth(1).click();
  await expect.poll(async () => (await sent(page)).find((m) => m.type === "launch")?.app).toBe("b|0");

  // Out of the way while searching, back after it.
  await page.getByLabel("Search apps or the web").fill("fi");
  await expect(strip).toBeHidden();
  await page.getByLabel("Search apps or the web").fill("");
  await expect(strip).toBeVisible();

  // Switched off in Settings: gone.
  await page.goto("/settings");
  await page.getByRole("switch", { name: "Recently used apps" }).click();
  await page.goto("/apps");
  await expect(page.getByRole("search")).toBeVisible();
  await expect(strip).toBeHidden();
});

test("launcher: the main AI as a big tile and the work apps by the thumb – chosen in Settings", async ({ page }) => {
  const extra = [
    ["Claude", "com.anthropic.claude"],
    ["Gmail", "com.google.android.gm"],
    ["Calendar", "com.google.android.calendar"],
    ["Keep Notes", "com.google.android.keep"],
    ["Tasks", "com.google.android.apps.tasks"],
    ["Slack", "com.Slack"],
    ["Drive", "com.google.android.apps.docs"],
    ["Meet", "com.google.android.apps.tachyon"],
  ].map(([label, pkg], i) => ({ id: `x${i}|0`, label, package: pkg }));
  await fakeLauncher(page, extra);

  // Settings: start from the five, in this order (whatever an earlier run left).
  await page.goto("/settings");
  const section = page
    .getByRole("region", { name: "Apps page" })
    .or(page.locator("section").filter({ has: page.getByRole("heading", { name: "Apps page" }) }));
  await expect(section.getByRole("switch", { name: "Show the work apps" })).toBeEnabled();
  // Settled first (a tap right as the settings load can get lost).
  const setSwitch = async (name: string, on: boolean) =>
    expect(async () => {
      await page.goto("/settings");
      const toggle = section.getByRole("switch", { name });
      await expect(toggle).toBeEnabled();
      if ((await toggle.getAttribute("aria-checked")) !== String(on)) {
        await toggle.click();
        await expect(toggle).toHaveAttribute("aria-checked", String(on));
        await page.waitForTimeout(500);
        await page.reload();
      }
      await expect(section.getByRole("switch", { name })).toHaveAttribute("aria-checked", String(on), {
        timeout: 3000,
      });
    }).toPass({ timeout: 30_000 });
  await setSwitch("Show the main AI", true);
  await setSwitch("Show the work apps", true);
  const chips = section.getByRole("group", { name: "Work apps" }).getByRole("button");
  // The phone's apps are there (the AI found among them) before counting the chips.
  await expect(section.getByRole("list", { name: "Main AI" })).toContainText("Claude");
  // Take out what an earlier run left (a tap as the list redraws may need another go).
  await expect(async () => {
    while ((await chips.count()) > 0) await chips.first().click({ timeout: 2000 });
    await expect(chips).toHaveCount(0, { timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  const add = async (name: string) => {
    await section.getByLabel("Add an app…").fill(name.slice(0, 4));
    await section.getByRole("list", { name: "Apps to add" }).getByRole("button", { name }).click();
    await expect(chips.filter({ hasText: name })).toHaveCount(1);
  };
  for (const name of ["Gmail", "Calendar", "Keep Notes", "Tasks"]) await add(name);
  await section.getByRole("radio", { name: "Two rows" }).click();

  // On the Apps page: the AI's tile (found without choosing) and the four in one row.
  await page.goto("/apps");
  const ai = page.getByRole("button", { name: "Claude, main AI" });
  const work = page.getByRole("list", { name: "Work apps" });
  await expect(ai).toBeVisible();
  await expect(work.getByRole("button")).toHaveText(["Gmail", "Calendar", "Keep Notes", "Tasks"]);
  const tops = async () =>
    work.getByRole("button").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(await tops()).size).toBe(1);
  // By the thumb: above the search.
  expect((await work.boundingBox())!.y).toBeLessThan((await page.getByRole("search").boundingBox())!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await ai.click();
  await expect.poll(async () => (await sent(page)).find((m) => m.type === "launch")?.app).toBe("x0|0");

  // Out of the way while searching; the results show big by the thumb.
  await page.getByLabel("Search apps or the web").fill("gma");
  await expect(work).toBeHidden();
  await page.getByLabel("Search apps or the web").fill("");
  await expect(work).toBeVisible();

  // Next to the title: work off for the evening – the AI takes the whole width – and on again.
  const toggle = page.getByRole("switch", { name: "Work apps" });
  await toggle.click();
  await expect(work).toBeHidden();
  expect((await ai.boundingBox())!.width).toBeGreaterThan(300);
  await toggle.click();
  await expect(work).toBeVisible();

  // A fifth: two rows instead of squeezing; held and dragged to the front in Settings.
  await page.goto("/settings");
  await add("Slack");
  const from = (await chips.filter({ hasText: "Slack" }).boundingBox())!;
  const to = (await chips.filter({ hasText: "Gmail" }).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 10, to.y + to.height / 2, { steps: 12 });
  await page.mouse.move(to.x + 4, to.y + to.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(chips).toHaveText(["Slack", "Gmail", "Calendar", "Keep Notes", "Tasks"]);
  await page.goto("/apps");
  await expect(work.getByRole("button")).toHaveText(["Slack", "Gmail", "Calendar", "Keep Notes", "Tasks"]);
  expect(new Set(await tops()).size).toBe(2);

  // Seven: two rows, all in view – or one row to scroll through.
  await page.goto("/settings");
  await add("Drive");
  await add("Meet");
  await page.goto("/apps");
  await expect(work.getByRole("button")).toHaveCount(7);
  expect(new Set(await tops()).size).toBe(2);
  await page.goto("/settings");
  await section.getByRole("radio", { name: "Scroll" }).click();
  await page.goto("/apps");
  await expect(work.getByRole("button")).toHaveCount(7);
  expect(new Set(await tops()).size).toBe(1);
  expect(await work.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);

  // Switched off: gone.
  await page.goto("/settings");
  await section.getByRole("radio", { name: "Two rows" }).click();
  await section.getByRole("switch", { name: "Show the main AI" }).click();
  await section.getByRole("switch", { name: "Show the work apps" }).click();
  await page.goto("/apps");
  await expect(page.getByRole("search")).toBeVisible();
  await expect(work).toBeHidden();
  await expect(page.getByRole("button", { name: "Claude, main AI" })).toHaveCount(0);
  // Back on for the next run.
  await page.goto("/settings");
  await section.getByRole("switch", { name: "Show the main AI" }).click();
  await section.getByRole("switch", { name: "Show the work apps" }).click();
  await expect(section.getByRole("switch", { name: "Show the work apps" })).toBeChecked();
});

test("launcher: block an app for good – confirm, no unblock, greyed out and not opened", async ({ page }) => {
  const tor = { id: "t|0", label: "Tor Browser", package: "org.torproject.torbrowser" };
  await fakeLauncher(page, [tor]);
  const loaded = page.waitForResponse(
    (r) => r.url().includes("/rest/v1/blocked_apps") && r.request().method() === "GET",
  );
  await page.goto("/settings");
  const section = page.locator("section").filter({ hasText: "Blocked apps" }).first();
  const list = section.getByRole("list", { name: "Blocked apps" });
  // (The app can't delete rows, so a local database may still have it from an earlier run.)
  const already = ((await (await loaded).json()) as { package: string }[]).some((b) => b.package === tor.package);
  await expect(section.getByLabel("Add an app to block")).toBeVisible();

  if (!already) {
    // Cancelling the confirmation blocks nothing.
    await section.getByLabel("Add an app to block").fill("tor");
    await section
      .getByRole("list", { name: "Apps to block" })
      .getByRole("button", { name: /Tor Browser/ })
      .click();
    await expect(section.getByText("Block Tor Browser for good?")).toBeVisible();
    await section.getByRole("button", { name: "Cancel" }).click();
    await expect(list.getByText(tor.label)).toHaveCount(0);

    await section.getByLabel("Add an app to block").fill("tor");
    await section
      .getByRole("list", { name: "Apps to block" })
      .getByRole("button", { name: /Tor Browser/ })
      .click();
    await section.getByRole("button", { name: "Block", exact: true }).click();
  }
  // Listed for good – nothing here unblocks it – and handed to the phone.
  await expect(list.getByText(tor.label)).toBeVisible();
  await expect(section.getByRole("button", { name: /unblock/i })).toHaveCount(0);
  await expect(section.getByText(/delete its row in Supabase/)).toBeVisible();
  await expect
    .poll(async () => (await sent(page)).filter((m) => m.type === "setBlockedApps").at(-1)?.packages)
    .toContain(tor.package);

  // Without the service on, a note offers to turn it on (opens accessibility).
  await section.getByRole("button", { name: "Turn on" }).click();
  await expect.poll(async () => (await sent(page)).some((m) => m.type === "filterSettings")).toBe(true);

  // In the apps list it's greyed out and a tap only says it's blocked.
  await page.goto("/apps");
  await page.getByRole("button", { name: "All apps A–Z" }).click();
  await page.getByRole("list", { name: "Apps" }).getByRole("button", { name: "Tor Browser (blocked)" }).click();
  await expect(page.getByText("Tor Browser is blocked")).toBeVisible();
  expect((await sent(page)).some((m) => m.type === "launch" && m.app === tor.id)).toBe(false);
});

test("launcher: time limits – pick apps and steps, handed to the phone, switched off and deleted", async ({ page }) => {
  await fakeLauncher(page);
  await page.goto("/settings");
  const section = page.locator("section").filter({ hasText: "Time limits" }).last();
  const limitsSent = async () =>
    ((await sent(page)).filter((m) => m.type === "setAppLimits").at(-1)?.limits ?? []) as {
      packages: string[];
      steps: unknown[];
      counting: string;
      repeatEvery: number | null;
    }[];
  const forBank = async () => (await limitsSent()).find((l) => l.packages.includes("de.bank"));

  // Without an app, a new limit is simply not made.
  await section.getByRole("button", { name: "Add a time limit" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("heading", { name: "New time limit" })).toBeVisible();
  await sheet.getByRole("button", { name: "Cancel" }).click();
  await expect(sheet).toHaveCount(0);

  // An app, the default steps (warning at 20, a 5-minute wait at 40), the wait made longer.
  await section.getByRole("button", { name: "Add a time limit" }).click();
  await sheet.getByLabel("Apps (their time adds up)").fill("ban");
  await sheet.getByRole("list", { name: "Apps to add" }).getByRole("button", { name: "Bank" }).click();
  await expect(sheet.getByRole("button", { name: "Remove Bank" })).toBeVisible();
  await sheet.getByLabel("Step 2: wait how many minutes").fill("10");
  await sheet.getByRole("button", { name: "Done" }).click();

  const row = section.getByRole("list", { name: "Time limits" }).getByRole("listitem").filter({ hasText: "Bank" });
  await expect(row).toContainText("20 min: warning · 40 min: wait 10 min · then every 20 min");
  await expect.poll(forBank).toEqual({
    id: expect.any(String),
    packages: ["de.bank"],
    labels: ["Bank"],
    steps: [
      { after: 20, action: "warn" },
      { after: 40, action: "wait", wait: 10 },
    ],
    counting: "day",
    repeatEvery: 20,
  });

  // Changed: per visit, only the wait, not again.
  await row.getByRole("button", { name: /Bank/ }).click();
  await sheet.getByRole("radio", { name: "Per visit" }).click();
  await sheet.getByRole("button", { name: "Remove step 1" }).click();
  await sheet.getByRole("switch", { name: "Repeat the last step" }).click();
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(row).toContainText("40 min: wait 10 min (per visit)");
  await expect.poll(async () => (await forBank())?.repeatEvery).toBeNull();
  expect((await forBank())?.counting).toBe("visit");

  // Off: the phone no longer has it. Without the accessibility service, a note says why it isn't counted.
  await row.getByRole("switch").click();
  await expect.poll(forBank).toBeUndefined();
  await expect(section.getByText(/Not counted yet/)).toBeVisible();

  // Deleted.
  await row.getByRole("button", { name: /Bank/ }).click();
  await sheet.getByRole("button", { name: "Delete this time limit" }).click();
  await expect(row).toHaveCount(0);
});

test("launcher: blocked sections – switched on from the built-in ones, how, and off", async ({ page }) => {
  await fakeLauncher(page, [
    { id: "y|0", label: "YouTube", package: "com.google.android.youtube" },
    { id: "s|0", label: "Snapchat", package: "com.snapchat.android" },
  ]);
  const loaded = page.waitForResponse(
    (r) => r.url().includes("/rest/v1/section_blocks") && r.request().method() === "GET",
  );
  await page.goto("/settings");
  await loaded;
  const section = page.locator("section").filter({ hasText: "Blocked sections" }).last();
  const list = section.getByRole("list", { name: "Blocked sections" });
  const onPhone = async () =>
    ((await sent(page)).filter((m) => m.type === "setSectionBlocks").at(-1)?.sections ?? []) as {
      package: string;
      name: string;
      markers: string[];
      action: string;
    }[];
  const row = (name: string) => list.getByRole("listitem").filter({ hasText: name });
  // (A local database may still have them from an earlier run: start from off.)
  for (const name of ["YouTube · Shorts", "Snapchat · Spotlight"]) {
    const toggle = row(name).getByRole("switch");
    await expect(toggle).toBeVisible();
    if ((await toggle.getAttribute("aria-checked")) === "true") await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
  }

  // All built in: switched on, they go to the phone with their markers.
  await expect(row("Snapchat · Stories")).toContainText("Off");
  await row("Snapchat · Spotlight").getByRole("switch").click();
  await expect(row("Snapchat · Spotlight")).toContainText("Closes the app");
  await row("YouTube · Shorts").getByRole("switch").click();
  await expect(row("YouTube · Shorts")).not.toContainText("Off");
  await expect
    .poll(async () => (await onPhone()).find((s) => s.name === "Spotlight"))
    .toMatchObject({
      package: "com.snapchat.android",
      markers: ["id:spotlight_container", "id:upp-subscriber-count"],
      action: "home",
    });
  expect((await onPhone()).find((s) => s.name === "Shorts")?.markers.length).toBeGreaterThan(0);

  // How: going back, or closing.
  const sheet = page.getByRole("dialog");
  await row("YouTube · Shorts").getByRole("button", { name: "YouTube · Shorts" }).click();
  await sheet.getByRole("radio", { name: "Go back" }).click();
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(row("YouTube · Shorts")).toContainText("Goes back");
  await row("YouTube · Shorts").getByRole("button", { name: "YouTube · Shorts" }).click();
  await sheet.getByRole("radio", { name: "Close the app" }).click();
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(row("YouTube · Shorts")).toContainText("Closes the app");
  await expect.poll(async () => (await onPhone()).find((s) => s.name === "Shorts")?.action).toBe("home");

  // Off again: gone from the phone.
  await row("Snapchat · Spotlight").getByRole("switch").click();
  await row("YouTube · Shorts").getByRole("switch").click();
  await expect.poll(async () => (await onPhone()).length).toBe(0);

  // Not caught: capture the screen in the app, come back, and it's there to copy.
  await section.getByRole("button", { name: "Capture Snapchat" }).click();
  await expect
    .poll(async () =>
      (await sent(page)).some((m) => m.type === "captureScreen" && m.package === "com.snapchat.android"),
    )
    .toBe(true);
  await page.evaluate(() => {
    (window as unknown as Record<string, unknown>).__captured = '"Spotlight" id=tab [SELECTED]\n';
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(section.getByLabel("Captured screen")).toContainText('"Spotlight" id=tab [SELECTED]');
  await section.getByRole("button", { name: "Clear" }).click();
  await expect(section.getByLabel("Captured screen")).toHaveCount(0);
});

test("launcher: a web app pinned from a browser opens like an app, outside the per-app settings", async ({ page }) => {
  const web = { id: "shortcut:org.mozilla.firefox/yt|0", label: "YT", package: "org.mozilla.firefox", shortcut: true };
  await fakeLauncher(page, [web]);
  await page.goto("/apps");
  await page.getByRole("button", { name: "All apps A–Z" }).click();
  const tile = page.getByRole("button", { name: "YT", exact: true });
  await tile.click();
  await expect.poll(async () => (await sent(page)).find((m) => m.type === "launch")?.app).toBe(web.id);

  // Blocking works per app: the web app isn't one of them.
  await page.goto("/settings");
  const section = page.locator("section").filter({ hasText: "Blocked apps" }).first();
  await section.getByLabel("Add an app to block").fill("YT");
  await expect(section.getByText("No app called “YT”.")).toBeVisible();
});

test("launcher: a low battery shows on Home, more urgent lower down, gone while charging", async ({ page }) => {
  await fakeLauncher(page);
  await page.addInitScript(() => {
    (window as unknown as { __battery: object }).__battery = { level: 12, charging: false };
  });
  await page.goto("/");
  const bar = page.getByRole("status").filter({ hasText: "Battery" });
  await expect(bar).toContainText("Battery 12%");
  await expect(bar).toHaveAttribute("data-battery", "low");
  // Right below the search.
  const search = (await page.getByRole("search").boundingBox())!;
  expect((await bar.boundingBox())!.y).toBeGreaterThan(search.y);

  const emit = (battery: object) =>
    page.evaluate((b) => (window as unknown as { __launcherEmit: (e: object) => void }).__launcherEmit(b), {
      type: "battery",
      ...battery,
    });
  await emit({ level: 4, charging: false });
  await expect(bar).toHaveAttribute("data-battery", "critical");
  await emit({ level: 4, charging: true });
  await expect(bar).toBeHidden();

  // Settings → Android launcher: from which level on (or never).
  const level = page.getByRole("radiogroup", { name: "Low battery warning" });
  await page.goto("/settings");
  await level.getByRole("radio", { name: "Off" }).click();
  await page.goto("/");
  await expect(page.getByRole("search")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Battery" })).toBeHidden();
  await page.goto("/settings");
  await level.getByRole("radio", { name: "15%" }).click();
  await expect(level.getByRole("radio", { name: "15%" })).toBeChecked();
});

test("launcher: a newer app version is offered on the home screen", async ({ page }) => {
  await fakeLauncher(page);
  await page.route("**/launcher/version.json", (route) =>
    route.fulfill({ json: { versionCode: 7, versionName: "1.7" } }),
  );
  await page.goto("/");
  await expect(page.getByText("Launcher update 1.7")).toBeVisible();
  await page.getByRole("button", { name: "Install" }).click();
  await expect.poll(async () => (await sent(page)).some((m) => m.type === "update")).toBe(true);
});

test("launcher: a version published while it stays open shows up once it comes back to the front", async ({ page }) => {
  await fakeLauncher(page);
  // At first nothing newer than the installed app is out.
  let published = { versionCode: 1, versionName: "1.1" };
  await page.route("**/launcher/version.json", (route) => route.fulfill({ json: published }));
  const checked = page.waitForResponse("**/launcher/version.json");
  await page.goto("/");
  await checked;
  await expect(page.getByText(/Launcher update/)).toHaveCount(0);

  // Published meanwhile; the launcher is never restarted, only brought back to the front.
  published = { versionCode: 9, versionName: "1.9" };
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.getByText("Launcher update 1.9")).toBeVisible();
});

test("launcher: searching apps scrolls down to the best matches by the thumb", async ({ page }) => {
  // A launcher with many apps, so the search results are taller than the screen.
  await page.addInitScript(() => {
    const listeners: ((e: { data: string }) => void)[] = [];
    const names = "ABCDEFGHIJKLMNOPQRSTUVWX".split("").map((c) => `Tool ${c}`);
    const apps = names.map((label, i) => ({
      id: `${i}|0`,
      label,
      package: `p.${i}`,
      icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E",
    }));
    (window as unknown as Record<string, unknown>).SmartLauncher = {
      postMessage(raw: string) {
        const m = JSON.parse(raw);
        const a =
          m.type === "hello"
            ? { version: 9, features: [] }
            : m.type === "apps"
              ? { apps }
              : m.type === "appFilter"
                ? { enabled: false, blocked: [] }
                : { ok: true };
        setTimeout(() => listeners.forEach((l) => l({ data: JSON.stringify({ ...a, id: m.id }) })), 5);
      },
      addEventListener(_t: string, l: (e: { data: string }) => void) {
        listeners.push(l);
      },
    };
  });
  await page.goto("/apps");
  const scroller = page
    .locator("[aria-label='Apps']")
    .locator("xpath=ancestor::div[contains(@class,'overflow-y-auto')]");
  await page.getByLabel("Search apps or the web").fill("tool"); // matches all 24
  // The results fill past one screen and the view scrolls to the bottom (newest by the thumb).
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await expect.poll(() => scroller.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThan(4);
});

test("without the launcher app nothing of it shows", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByLabel("Search the web")).toHaveCount(0);
  const tabs = page.getByRole("navigation", { name: "Main" }).last();
  await tabs.getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/apps");
  await expect(page.getByText(/apps show up here in the Android launcher app/)).toBeVisible();
});
