import { describe, expect, it } from "vitest";
import { aiPackage, DEFAULT_APPS_PAGE, parseAppsPage, workGrid, workPackages } from "./apps-page";

describe("apps page", () => {
  it("reads what's stored, the defaults for the rest", () => {
    expect(parseAppsPage(undefined)).toEqual(DEFAULT_APPS_PAGE);
    expect(parseAppsPage({ work: ["a", "a", 3, "b"], workLayout: "row", showAi: false })).toMatchObject({
      work: ["a", "b"],
      workLayout: "row",
      showAi: false,
    });
  });

  it("uses the suggested apps until chosen, and only installed ones", () => {
    const installed = new Set(["com.openai.chatgpt", "com.google.android.gm", "com.Slack", "x.y"]);
    expect(aiPackage(DEFAULT_APPS_PAGE, installed)).toBe("com.openai.chatgpt");
    expect(aiPackage({ ...DEFAULT_APPS_PAGE, ai: "not.installed" }, installed)).toBeNull();
    expect(workPackages(DEFAULT_APPS_PAGE, installed)).toEqual(["com.google.android.gm", "com.Slack"]);
    expect(workPackages({ ...DEFAULT_APPS_PAGE, work: ["x.y", "gone"] }, installed)).toEqual(["x.y"]);
  });

  it("lays out up to four in a row, more in two rows, very many scroll", () => {
    expect(workGrid(4, "rows")).toEqual({ rows: 1, columns: 4, scrolls: false });
    expect(workGrid(3, "rows")).toEqual({ rows: 1, columns: 4, scrolls: false });
    expect(workGrid(5, "rows")).toEqual({ rows: 2, columns: 3, scrolls: false });
    expect(workGrid(8, "rows")).toEqual({ rows: 2, columns: 4, scrolls: false });
    expect(workGrid(10, "rows")).toEqual({ rows: 2, columns: 5, scrolls: true });
    expect(workGrid(6, "row")).toEqual({ rows: 1, columns: 6, scrolls: true });
  });
});
