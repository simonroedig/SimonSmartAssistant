import { expect, type Page, test } from "@playwright/test";
import { mockWeather } from "./helpers";

test.beforeEach(async ({ page }) => {
  await mockWeather(page);
});

/** Runs `action` and waits until the change it makes has been written. */
async function saved(page: Page, action: () => Promise<unknown>) {
  const response = page.waitForResponse(
    (r) => r.url().includes("/rest/v1/user_settings") && r.request().method() !== "GET",
  );
  await action();
  await response;
}

async function openSettings(page: Page) {
  const loaded = page.waitForResponse(
    (r) => r.url().includes("/rest/v1/user_settings") && r.request().method() === "GET",
  );
  await page.goto("/settings");
  await loaded;
}

/** The side bar's links ("first"), or those of the tab bar's first page ("last"). */
const labels = async (page: Page, nav: "first" | "last") => {
  // The names under the icons (an icon may show a number in its drawing).
  const all = await page
    .getByRole("navigation", { name: "Main" })
    [nav]()
    .getByRole("link")
    .evaluateAll((links) =>
      links.map((link) =>
        [...link.childNodes]
          .filter((node) => node.nodeName.toLowerCase() !== "svg")
          .map((node) => node.textContent)
          .join("")
          .trim(),
      ),
    );
  return nav === "last" ? all.slice(0, 5) : all;
};

test("menu: the order of the phone's tab bar and of the side bar is set in Settings", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSettings(page);
  const phone = page.getByRole("group", { name: "Phone tab bar" });

  // Default: Shopping, Backlog | Home | Planner, Notes.
  await expect.poll(() => labels(page, "last")).toEqual(["Shop", "Backlog", "Home", "Planner", "Notes"]);

  // Tap two to swap them.
  await phone.getByRole("button", { name: "Shop" }).click();
  await expect(phone.getByRole("button", { name: "Shop" })).toHaveAttribute("aria-pressed", "true");
  await saved(page, () => phone.getByRole("button", { name: "Notes" }).click());
  await expect.poll(() => labels(page, "last")).toEqual(["Notes", "Backlog", "Home", "Planner", "Shop"]);

  // The server already renders the new order (no jump while loading).
  const html = await (await page.request.get("/notes")).text();
  const tabbar = html.slice(html.indexOf("data-tabbar"));
  expect(tabbar.indexOf(">Notes<")).toBeLessThan(tabbar.indexOf(">Shop<"));

  // Home on the left.
  await saved(page, () => page.getByRole("radio", { name: "Home on the left" }).click());
  await expect.poll(() => labels(page, "last")).toEqual(["Home", "Notes", "Backlog", "Planner", "Shop"]);
  await saved(page, () => page.getByRole("radio", { name: "Home in the middle" }).click());

  // Back to the default.
  await phone.getByRole("button", { name: "Notes" }).click();
  await saved(page, () => phone.getByRole("button", { name: "Shop" }).click());
  await expect.poll(() => labels(page, "last")).toEqual(["Shop", "Backlog", "Home", "Planner", "Notes"]);

  // Attached to the screen edges, then floating again (as wide as the cards) – the
  // phone's choice leaves the side bar of PC and wall display alone.
  const bar = page.locator("[data-tabbar]");
  const phoneStyle = page.getByRole("radiogroup", { name: "Phone menu bar style" });
  await saved(page, () => phoneStyle.getByRole("radio", { name: "Attached" }).click());
  await expect(bar).toHaveAttribute("data-attached", "");
  expect((await bar.boundingBox())!.width).toBe(390);
  await expect(page.locator("nav:not([data-tabbar])")).not.toHaveAttribute("data-attached");
  await saved(page, () => phoneStyle.getByRole("radio", { name: "Floating" }).click());
  await expect(bar).not.toHaveAttribute("data-attached");
  expect((await bar.boundingBox())!.width).toBe(390 - 2 * 16);

  // The side bar of PC and wall display has its own order; Home stays on top.
  await page.setViewportSize({ width: 1440, height: 900 });
  const rail = page.getByRole("group", { name: "Side bar" });
  await expect(rail.getByRole("button", { name: "Home (stays in place)" })).toBeDisabled();
  await rail.getByRole("button", { name: "Planner" }).click();
  await saved(page, () => rail.getByRole("button", { name: "Weather" }).click());
  await expect
    .poll(() => labels(page, "first"))
    .toEqual(["Home", "Weather", "Shop", "Backlog", "Notes", "Planner", "Media", "Mind", "Settings"]);
  await rail.getByRole("button", { name: "Weather" }).click();
  await saved(page, () => rail.getByRole("button", { name: "Planner" }).click());
  await expect
    .poll(() => labels(page, "first"))
    .toEqual(["Home", "Planner", "Shop", "Backlog", "Notes", "Weather", "Media", "Mind", "Settings"]);
});

test("menu: the phone's tab bar swipes to Media, Weather and Settings; Home has the daily briefing up top", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // Home: no Media or Settings icons up top (they're on the bar's second page) – the briefing.
  await page.goto("/");
  await expect(page.locator("main").getByRole("link", { name: "Media", exact: true })).toHaveCount(0);
  await expect(page.locator("main").getByRole("link", { name: "Settings", exact: true })).toHaveCount(0);
  await expect(page.locator("main").getByRole("button", { name: /^Daily briefing/ })).toBeVisible();
  const bar = page.locator("[data-tabbar]");
  const pages = bar.locator("[data-tab-pages]");
  const inView = async (name: string) => {
    const b = (await bar.getByRole("link", { name, exact: true }).boundingBox())!;
    return b.x >= 0 && b.x + b.width <= 390;
  };
  expect(await inView("Home")).toBe(true);
  expect(await inView("Media")).toBe(false);
  // Swiping the bar (it scrolls sideways and snaps) shows the second page.
  await pages.evaluate((el) => el.scrollTo({ left: el.clientWidth, behavior: "instant" }));
  await expect.poll(() => inView("Weather")).toBe(true);
  await bar.getByRole("link", { name: "Media", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Media" })).toBeVisible();
  // On one of its pages the bar opens on that second page.
  await expect.poll(() => inView("Weather")).toBe(true);
  await bar.getByRole("link", { name: "Weather", exact: true }).click();
  await expect(page).toHaveURL(/\/weather$/);
  await expect(bar.getByRole("link", { name: "Weather", exact: true })).toHaveAttribute("aria-current", "page");
  // One highlight for both pages, quick: from Weather back to Home it glides back from the
  // second page (not in from the left edge, where a page's own highlight would wait).
  const pill = bar.locator(".ui-pill");
  await expect(pill).toHaveCount(1);
  expect(parseFloat(await pill.evaluate((el) => (el as HTMLElement).style.left))).toBeGreaterThanOrEqual(50);
  expect(await pill.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe("0.2s");
  await pages.evaluate((el) => el.scrollTo({ left: 0, behavior: "instant" }));
  await bar.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect
    .poll(async () => parseFloat(await pill.evaluate((el) => (el as HTMLElement).style.left)))
    .toBeLessThan(50);
});

test("menu: all at once – Media, Mind, Weather and Settings small at both ends, nothing to swipe", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSettings(page);
  const bar = page.locator("[data-tabbar]");
  const twoPages = (await bar.boundingBox())!.height;
  const layout = page.getByRole("radiogroup", { name: "Phone menu bar layout" });
  await saved(page, () => layout.getByRole("radio", { name: "All at once" }).click());
  try {
    await expect(bar).toHaveAttribute("data-layout", "all");
    await expect(bar.locator("[data-tab-pages]")).toHaveCount(0);
    // All nine in view, the bar no higher than with two pages.
    for (const name of ["Media", "Mind", "Shop", "Backlog", "Home", "Planner", "Notes", "Weather", "Settings"]) {
      const b = (await bar.getByRole("link", { name, exact: true }).boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(390);
    }
    expect((await bar.boundingBox())!.height).toBeLessThanOrEqual(twoPages + 1);
    // The pairs bare, or each on a faint box.
    await expect(bar.locator("[data-pair=plain]")).toHaveCount(2);
    await saved(page, () =>
      page.getByRole("radiogroup", { name: "Small ones" }).getByRole("radio", { name: "Boxed" }).click(),
    );
    await expect(bar.locator("[data-pair=boxed]")).toHaveCount(2);
    await saved(page, () =>
      page.getByRole("radiogroup", { name: "Small ones" }).getByRole("radio", { name: "Plain" }).click(),
    );
    // A small one: highlighted itself, the big ones' highlight hidden.
    await bar.getByRole("link", { name: "Mind", exact: true }).click();
    await expect(page).toHaveURL(/\/mind$/);
    const mind = bar.getByRole("link", { name: "Mind", exact: true });
    await expect(mind).toHaveAttribute("aria-current", "page");
    // One highlight for all nine: it sits on the small one (and its line steps aside)…
    const pill = bar.locator(".ui-pill");
    await expect(pill).toHaveCount(1);
    const on = async (name: string) => {
      const [p, l] = [(await pill.boundingBox())!, (await bar.getByRole("link", { name, exact: true }).boundingBox())!];
      return Math.abs(p.x - l.x) < 1 && Math.abs(p.y - l.y) < 1 && Math.abs(p.width - l.width) < 1;
    };
    await expect.poll(() => on("Mind")).toBe(true);
    await expect(bar.locator("[data-pair-line]").first()).toHaveCSS("opacity", "0");
    // …and glides from there to a big one.
    await bar.getByRole("link", { name: "Planner", exact: true }).click();
    await expect(page).toHaveURL(/\/planner$/);
    await expect.poll(() => on("Planner")).toBe(true);
    await expect(bar.locator("[data-pair-line]").first()).toHaveCSS("opacity", "1");
  } finally {
    await openSettings(page);
    await saved(page, () => layout.getByRole("radio", { name: "Two pages" }).click());
  }
});

test("menu: with the second page, a scroll that starts on the tab bar still scrolls the page", async ({ browser }) => {
  const context = await browser.newContext({
    storageState: "e2e/.auth/user.json",
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  await mockWeather(page);
  await page.goto("/");
  const bar = page.locator("[data-tabbar]");
  await expect(bar.locator("[data-tab-pages]")).toBeVisible();
  await page.waitForTimeout(500);
  const cdp = await context.newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x: number, y: number) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }] });
  const box = (await bar.boundingBox())!;
  const y = box.y + box.height / 2;

  // Up from the bar: the home screen scrolls.
  await touch("touchStart", 195, y);
  for (let i = 1; i <= 10; i++) await touch("touchMove", 195, y - i * 40);
  await touch("touchEnd", 0, 0);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);

  // Sideways on the bar: its second page.
  await touch("touchStart", 330, y);
  for (let i = 1; i <= 8; i++) await touch("touchMove", 330 - i * 35, y);
  await touch("touchEnd", 0, 0);
  await expect.poll(() => bar.locator("[data-tab-pages]").evaluate((el) => el.scrollLeft)).toBeGreaterThan(300);

  await context.close();
});

test("menu: in a low window the side bar still shows everything – icons only when very low", async ({ page }) => {
  await page.goto("/");
  const rail = page.getByRole("navigation", { name: "Main" }).first();
  for (const height of [520, 420]) {
    await page.setViewportSize({ width: 1200, height });
    const settings = rail.getByRole("link", { name: "Settings" });
    await expect(settings).toBeVisible();
    const box = (await settings.boundingBox())!;
    expect(box.y + box.height, `${height}px`).toBeLessThanOrEqual(height);
  }
  // At 420px: the names are gone from view, but still there for screen readers and as tooltips.
  await expect(rail.getByRole("link", { name: "Media" })).toHaveAttribute("title", "Media");
  expect(
    await rail.getByText("Media", { exact: true }).evaluate((el) => el.getBoundingClientRect().width),
  ).toBeLessThanOrEqual(1);
});
