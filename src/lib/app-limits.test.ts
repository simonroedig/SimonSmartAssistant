import { describe, expect, it } from "vitest";
import type { AppLimitRow } from "@/data/core";
import { appsLabel, limitProblem, limitsForPhone, limitSummary, readLimit, sortSteps } from "./app-limits";

const row = (patch: Partial<AppLimitRow>): AppLimitRow => ({
  id: "1",
  user_id: "u",
  apps: [{ package: "com.reddit.frontpage", label: "Reddit" }],
  steps: [
    { after: 40, action: "wait", wait: 5 },
    { after: 20, action: "warn" },
  ],
  counting: "day",
  repeat_every: 20,
  enabled: true,
  created_at: "",
  updated_at: "",
  ...patch,
});

describe("app limits", () => {
  it("reads a stored limit: steps in time order, odd entries left out", () => {
    const limit = readLimit(
      row({
        apps: [{ package: "com.reddit.frontpage", label: "Reddit" }, { package: "not a package" }, null],
        steps: [
          { after: 40, action: "wait", wait: 5 },
          { after: 20, action: "warn" },
          { after: 30, action: "wait" },
          { action: "close" },
        ],
      }),
    );
    expect(limit.apps).toEqual([{ package: "com.reddit.frontpage", label: "Reddit" }]);
    expect(limit.steps).toEqual([
      { after: 20, action: "warn" },
      { after: 40, action: "wait", wait: 5 },
    ]);
  });

  it("keeps one step per minute – the later one", () => {
    expect(
      sortSteps([
        { after: 20, action: "warn" },
        { after: 20, action: "close" },
      ]),
    ).toEqual([{ after: 20, action: "close" }]);
  });

  it("says what it does in one line", () => {
    const limit = readLimit(row({}));
    expect(limitSummary(limit)).toBe("20 min: warning · 40 min: wait 5 min · then every 20 min");
    expect(limitSummary({ ...limit, repeatEvery: null, counting: "visit" })).toBe(
      "20 min: warning · 40 min: wait 5 min (per visit)",
    );
    // Once closed, nothing comes again.
    expect(limitSummary({ ...limit, steps: [{ after: 30, action: "close" }] })).toBe("30 min: close");
    expect(
      appsLabel([
        { package: "a.b", label: "Reddit" },
        { package: "c.d", label: "YouTube" },
      ]),
    ).toBe("Reddit and YouTube");
    expect(appsLabel(["A", "B", "C", "D"].map((label) => ({ package: "x.y", label })))).toBe("A, B and 2 more");
  });

  it("only hands the phone limits that are on and complete", () => {
    const on = readLimit(row({}));
    const off = readLimit(row({ id: "2", enabled: false }));
    const closing = { ...readLimit(row({ id: "3" })), steps: [{ after: 30, action: "close" as const }] };
    expect(limitsForPhone([on, off, closing])).toEqual([
      {
        id: "1",
        packages: ["com.reddit.frontpage"],
        labels: ["Reddit"],
        steps: on.steps,
        counting: "day",
        repeatEvery: 20,
      },
      {
        id: "3",
        packages: ["com.reddit.frontpage"],
        labels: ["Reddit"],
        steps: closing.steps,
        counting: "day",
        repeatEvery: null,
      },
    ]);
    expect(limitProblem({ apps: [], steps: on.steps })).toBe("Pick an app first");
    expect(limitProblem({ apps: on.apps, steps: [] })).toBe("Add a step first");
    expect(limitProblem(on)).toBeNull();
  });
});
