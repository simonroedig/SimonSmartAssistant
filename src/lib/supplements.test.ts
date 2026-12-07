import { describe, expect, it } from "vitest";
import {
  DEFAULT_SUPPLEMENTS,
  dosesFor,
  dueSlots,
  isOtherDay,
  parseSupplements,
  readPlan,
  seasonOf,
  type SupplementPlan,
  withTaken,
} from "./supplements";

// A made-up plan (never a real one in the repository).
const PLAN = (() => {
  const read = readPlan(`Here you go:
\`\`\`json
{
  "items": [
    { "id": "a", "name": "Alpha" },
    { "id": "b", "name": "Beta" },
    { "id": "c", "name": "Gamma", "asNeeded": true }
  ],
  "doses": [
    { "item": "a", "slot": "morning", "count": 1 },
    { "item": "b", "slot": "morning", "count": 1, "seasons": ["winter"] },
    { "item": "b", "slot": "morning", "count": 1, "seasons": ["summer"], "everyOtherDay": true },
    { "item": "a", "slot": "evening", "count": 2 },
    { "item": "x", "slot": "evening", "count": 1 }
  ]
}
\`\`\``);
  if (!("plan" in read)) throw new Error(read.problem);
  return read.plan;
})();

const at = (day: string, time: string) => new Date(`${day}T${time}:00`);
const prefs = (plan: SupplementPlan | null = PLAN) => ({ ...DEFAULT_SUPPLEMENTS, plan });

describe("supplements", () => {
  it("reads a pasted plan (in a code block), leaves out what doesn't fit, says why it can't", () => {
    expect(PLAN.items.map((i) => i.id)).toEqual(["a", "b", "c"]);
    expect(PLAN.doses).toHaveLength(4); // the one for an unknown supplement is gone
    expect(PLAN.winterMonths).toEqual([10, 11, 12, 1, 2, 3]);
    expect(readPlan("not json")).toEqual({ problem: expect.any(String) });
    expect(readPlan({ items: [] })).toEqual({ problem: expect.any(String) });
  });

  it("alternates strictly, across the ends of months and years", () => {
    expect(isOtherDay("1970-01-01")).toBe(true);
    expect(isOtherDay("2026-12-07")).toBe(true);
    expect(isOtherDay("2026-12-08")).toBe(false);
    // 31 January → 1 February: still alternating.
    expect(isOtherDay("2027-01-31")).not.toBe(isOtherDay("2027-02-01"));
    expect(isOtherDay("2026-12-31")).not.toBe(isOtherDay("2027-01-01"));
  });

  it("picks the season's doses, the other-day ones only on those days, and leaves out what isn't at home", () => {
    expect(seasonOf(PLAN, "2026-12-07")).toBe("winter");
    expect(seasonOf(PLAN, "2027-06-01")).toBe("summer");
    const names = (day: string, away: string[] = []) => dosesFor(PLAN, day, "morning", away).map((d) => d.item.id);
    expect(names("2026-12-08")).toEqual(["a", "b"]);
    expect(names("2027-06-03")).toEqual(["a", "b"]); // an other day (even)
    expect(names("2027-06-02")).toEqual(["a"]);
    expect(names("2026-12-08", ["b"])).toEqual(["a"]);
  });

  it("shows the morning from its time, then the evening (past midnight too) – until ticked off", () => {
    expect(dueSlots(prefs(), at("2026-12-08", "03:30"))).toEqual({ day: "2026-12-07", slots: ["evening"] });
    expect(dueSlots(prefs(), at("2026-12-08", "04:00"))).toEqual({ day: "2026-12-08", slots: ["morning"] });
    expect(dueSlots(prefs(), at("2026-12-08", "18:00")).slots).toEqual(["evening"]);
    const taken = withTaken({}, "2026-12-08", "evening", true);
    expect(dueSlots({ ...prefs(), taken }, at("2026-12-08", "19:00")).slots).toEqual([]);
    expect(dueSlots({ ...prefs(), taken }, at("2026-12-08", "10:00")).slots).toEqual(["morning"]);
    expect(dueSlots(prefs(null), at("2026-12-08", "19:00")).slots).toEqual([]);
  });

  it("keeps only a couple of weeks of ticks, and survives being stored", () => {
    let taken = withTaken({ "2026-10-01": ["morning"] }, "2026-12-08", "evening", true);
    expect(Object.keys(taken)).toEqual(["2026-12-08"]);
    taken = withTaken(taken, "2026-12-08", "evening", false);
    expect(taken["2026-12-08"]).toEqual([]);
    const stored = parseSupplements(JSON.parse(JSON.stringify({ ...prefs(), taken, away: ["b"] })));
    expect(stored.plan?.items).toHaveLength(3);
    expect(stored.away).toEqual(["b"]);
    expect(parseSupplements(undefined)).toEqual(DEFAULT_SUPPLEMENTS);
  });
});
