import { describe, expect, it } from "vitest";
import { DEFAULT_NAVIGATION, navigationFromCookie, parseNavigation, phoneTabs, railItems, swap } from "./navigation";

describe("navigation order", () => {
  it("puts Home in the middle of the tab bar by default", () => {
    expect(phoneTabs(DEFAULT_NAVIGATION)).toEqual(["shopping", "backlog", "home", "planner", "notes"]);
    expect(railItems(DEFAULT_NAVIGATION)).toEqual([
      "home",
      "planner",
      "shopping",
      "backlog",
      "notes",
      "weather",
      "media",
      "mind",
    ]);
  });

  it("or on the left", () => {
    expect(phoneTabs({ ...DEFAULT_NAVIGATION, phoneHome: "left" })).toEqual([
      "home",
      "shopping",
      "backlog",
      "planner",
      "notes",
    ]);
  });

  it("swaps two sections", () => {
    expect(swap(["planner", "shopping", "backlog", "notes"], "planner", "notes")).toEqual([
      "notes",
      "shopping",
      "backlog",
      "planner",
    ]);
  });

  it("falls back to the default for anything that isn't a full order", () => {
    expect(parseNavigation(null)).toEqual(DEFAULT_NAVIGATION);
    expect(parseNavigation({ phone: ["planner", "planner", "notes", "backlog"], rail: ["weather"] })).toEqual(
      DEFAULT_NAVIGATION,
    );
    expect(parseNavigation({ phone: ["notes", "planner", "backlog", "shopping"], phoneHome: "left" })).toEqual({
      ...DEFAULT_NAVIGATION,
      phone: ["notes", "planner", "backlog", "shopping"],
      phoneHome: "left",
    });
  });

  it("adds Media and Mind to a rail order saved before they existed", () => {
    expect(parseNavigation({ rail: ["notes", "planner", "shopping", "backlog", "weather"] }).rail).toEqual([
      "notes",
      "planner",
      "shopping",
      "backlog",
      "weather",
      "media",
      "mind",
    ]);
    expect(parseNavigation({ rail: ["media", "notes", "planner", "shopping", "backlog", "weather"] }).rail).toEqual([
      "media",
      "notes",
      "planner",
      "shopping",
      "backlog",
      "weather",
      "mind",
    ]);
  });

  it("floats the menus unless attached – phone and rail each on their own", () => {
    expect(parseNavigation({})).toMatchObject({ phoneStyle: "floating", railStyle: "floating" });
    expect(parseNavigation({ phoneStyle: "attached" })).toMatchObject({
      phoneStyle: "attached",
      railStyle: "floating",
    });
    expect(parseNavigation({ phoneStyle: "glued" }).phoneStyle).toBe("floating");
    // The earlier shared setting carries over to both.
    expect(parseNavigation({ style: "attached" })).toMatchObject({ phoneStyle: "attached", railStyle: "attached" });
  });

  it("shows the tab bar in two pages unless all at once", () => {
    expect(parseNavigation({}).phoneLayout).toBe("pages");
    expect(parseNavigation({ phoneLayout: "all" }).phoneLayout).toBe("all");
    expect(parseNavigation({ phoneLayout: "grid" }).phoneLayout).toBe("pages");
    expect(parseNavigation({}).phonePairs).toBe("plain");
    expect(parseNavigation({ phonePairs: "boxed" }).phonePairs).toBe("boxed");
  });

  it("reads the cookie, encoded or not", () => {
    const nav = { ...DEFAULT_NAVIGATION, phoneHome: "left" as const };
    expect(navigationFromCookie(JSON.stringify(nav))).toEqual(nav);
    expect(navigationFromCookie(encodeURIComponent(JSON.stringify(nav)))).toEqual(nav);
    expect(navigationFromCookie("%E0%A4%A")).toEqual(DEFAULT_NAVIGATION);
    expect(navigationFromCookie(undefined)).toEqual(DEFAULT_NAVIGATION);
  });
});
