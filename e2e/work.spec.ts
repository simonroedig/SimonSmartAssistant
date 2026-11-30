import { expect, type Page, test } from "@playwright/test";
import { isDayOff } from "../src/lib/work-time";
import { mockWeather } from "./helpers";

test.beforeEach(async ({ page }) => {
  await mockWeather(page);
  await page.setViewportSize({ width: 390, height: 844 });
});

/** Monday of last week, as a day key and the way a day row names it. */
function lastMonday() {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7);
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const month = d.toLocaleDateString("en-GB", { month: "short" }).replace(".", "");
  return { key, row: `Mon ${d.getDate()} ${month}` };
}

/** A week folded away: opened here. */
async function openWeek(page: Page, key: string) {
  const header = page.locator(`#week-${key}`).getByRole("button", { name: /^W(eek )?\d+ / });
  if ((await header.getAttribute("aria-expanded")) === "false") await header.click();
  await expect(header).toHaveAttribute("aria-expanded", "true");
}

/** Settings → Work time → "Hide on days off". */
async function hideOnDaysOff(page: Page, on: boolean) {
  await page.goto("/settings");
  const toggle = page.getByRole("switch", { name: "Hide clock-in on days off" });
  await expect(toggle).toBeEnabled();
  if ((await toggle.getAttribute("aria-checked")) !== String(on)) await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", String(on));
}

async function clearDay(page: Page, row: string) {
  await page.getByRole("button", { name: new RegExp(`^${row}:`) }).click();
  const sheet = page.getByRole("dialog");
  const remove = sheet.getByRole("button", { name: "Remove this day's times" });
  if (await remove.isVisible()) await remove.click();
  else await sheet.getByRole("button", { name: "Done" }).click();
  await expect(sheet).toBeHidden();
}

test("work time: clock in and out on Home, a day's times and a week's hours in the planner's overview", async ({
  page,
}) => {
  // A weekend or a public holiday: the bar steps aside there (by default) – shown for the test.
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const dayOff = isDayOff(today, "BY");
  if (dayOff) await hideOnDaysOff(page, false);

  await page.goto("/");
  const bar = page.locator("[data-clock]");
  // Left running by an earlier run? Out first.
  await expect(bar.getByRole("button", { name: /^Clock (in|out)$/ })).toBeEnabled();
  if ((await bar.getAttribute("data-clock")) === "in") {
    await bar.getByRole("button", { name: "Clock out" }).click();
  }

  // In: the bar turns, says since when – and stays so after a reload (it's stored).
  await bar.getByRole("button", { name: "Clock in" }).click();
  await expect(bar).toHaveAttribute("data-clock", "in");
  await expect(bar).toContainText("since");
  await expect(page.getByText(/^Clocked in at \d\d:\d\d$/)).toBeVisible();
  await page.reload();
  await expect(bar).toHaveAttribute("data-clock", "in");
  await bar.getByRole("button", { name: "Clock out" }).click();
  await expect(bar).toHaveAttribute("data-clock", "out");
  await expect(bar).toContainText("today");

  // The bar opens the overview: a level below the planner.
  await bar.getByRole("link", { name: "Work time" }).click();
  await expect(page).toHaveURL(/\/planner\/work$/);
  await expect(page.locator("h1")).toHaveText("Work time");

  // A day of last week, typed in afterwards: 08:00 – 17:00 to start with, and a break not clocked.
  const monday = lastMonday();
  await page.getByRole("button", { name: "Show earlier weeks" }).waitFor();
  await openWeek(page, monday.key);
  await clearDay(page, monday.row);
  await page.getByRole("button", { name: new RegExp(`^${monday.row}:`) }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Add the day's time" }).click();
  await expect(sheet.getByRole("button", { name: "From: 08:00" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "To: 17:00" })).toBeVisible();
  await sheet.getByRole("button", { name: "30 min" }).click();
  await expect(sheet).toContainText("Worked 8:30 h");
  // A stretch ending before it starts: said in amber, never saved.
  await sheet.getByRole("button", { name: "Add a stretch" }).click();
  await sheet.getByRole("button", { name: "Remove stretch 2" }).click();
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(sheet).toBeHidden();
  const row = page.getByRole("button", { name: new RegExp(`^${monday.row}: 8:30 h`) });
  await expect(row).toContainText("08:00 – 17:00 · break 0:30 h");

  // The week's own hours: the difference shows, as a balance at the top too.
  const week = page.locator(`#week-${monday.key}`);
  await week.getByRole("button", { name: /hours it should have/ }).click();
  const target = page.getByRole("dialog");
  await target.getByRole("button", { name: "8 h", exact: true }).click();
  await target.getByRole("button", { name: "Done" }).click();
  await expect(week).toContainText("of 8:00 h");
  await expect(week).toContainText("+0:30 h");
  await expect(page.getByText("Balance")).toBeVisible();

  // The planner's day shows it, and leads back here, to that day.
  await page.goto(`/planner?day=${monday.key}`);
  await page.getByRole("link", { name: /Worked 8:30 h/ }).click();
  await expect(page).toHaveURL(new RegExp(`/planner/work\\?day=${monday.key}$`));
  await page.getByRole("button", { name: "Back to the planner" }).click();
  await expect(page).toHaveURL(/\/planner(\?|$)/);

  // Planner → Work time → Home: home, not back to the planner (the level in between goes too).
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main" }).last().getByRole("link", { name: "Planner" }).click();
  await expect(page).toHaveURL(/\/planner$/);
  await page.getByRole("button", { name: "Work time" }).click();
  await expect(page).toHaveURL(/\/planner\/work$/);
  // The newest week is open, the others folded – each opens and folds on a tap.
  const thisWeek = page
    .locator("[id^=week-]")
    .first()
    .getByRole("button", { name: /^W(eek )?\d+ / });
  await expect(thisWeek).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(`#week-${monday.key}`).getByRole("button", { name: /^W(eek )?\d+ / })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await thisWeek.click();
  await expect(thisWeek).toHaveAttribute("aria-expanded", "false");
  await thisWeek.click();
  await expect(thisWeek).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("navigation", { name: "Main" }).last().getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/$/);

  // Tidy up: the day and the week's hours go again.
  await page.goto(`/planner/work?day=${monday.key}`);
  await clearDay(page, monday.row);
  await expect(page.getByRole("button", { name: new RegExp(`^${monday.row}: no time`) })).toBeVisible();
  await week.getByRole("button", { name: /hours it should have/ }).click();
  await page.getByRole("dialog").getByLabel("Hours").fill("");
  await page.getByRole("dialog").getByRole("button", { name: "Done" }).click();
  // Nothing left in it: the week shows as one line again (when opened anew).
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(week.getByText("Hours it should have")).toBeVisible();
  await page.goto("/planner/work");
  await expect(week).toContainText("No time");

  if (dayOff) await hideOnDaysOff(page, true);
});
