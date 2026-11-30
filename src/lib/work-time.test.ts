import { describe, expect, it } from "vitest";
import {
  formatBalance,
  formatHours,
  isDayOff,
  openSession,
  parseHours,
  recentWeeks,
  rowsProblem,
  rowsToSessions,
  sessionsToRows,
  sessionMinutes,
  workDays,
  workWeek,
  type WorkSession,
} from "./work-time";

const at = (day: string, time: string) => new Date(`${day}T${time}:00`).toISOString();
const session = (id: string, day: string, start: string, end: string | null, breakMinutes = 0): WorkSession => ({
  id,
  started_at: at(day, start),
  ended_at: end ? at(day, end) : null,
  break_minutes: breakMinutes,
});

describe("work time", () => {
  it("counts a stretch until now while it runs, its break taken off", () => {
    const now = new Date(`2026-12-01T12:30:00`);
    expect(sessionMinutes(session("a", "2026-12-01", "08:00", null), now)).toBe(270);
    expect(sessionMinutes(session("a", "2026-12-01", "08:00", "17:00", 30), now)).toBe(510);
  });

  it("sums a day's stretches; the gaps between them are breaks", () => {
    const sessions = [
      session("b", "2026-12-01", "12:45", "17:15"),
      session("a", "2026-12-01", "08:30", "12:00", 15),
      session("c", "2026-12-02", "09:00", null),
    ];
    const days = workDays(sessions, new Date("2026-12-02T10:00:00"));
    const first = days.get("2026-12-01")!;
    expect(first.sessions.map((s) => s.id)).toEqual(["a", "b"]);
    expect(first.minutes).toBe(195 + 270);
    expect(first.breakMinutes).toBe(45 + 15);
    expect(first.end?.getHours()).toBe(17);
    expect(first.running).toBe(false);
    const second = days.get("2026-12-02")!;
    expect(second).toMatchObject({ minutes: 60, running: true, end: null });
    expect(openSession(sessions)?.id).toBe("c");
  });

  it("adds a week up and weighs it against its own target", () => {
    const days = workDays(
      [session("a", "2026-12-01", "08:00", "16:00"), session("b", "2026-12-03", "08:00", "18:00")],
      new Date("2026-12-07T10:00:00"),
    );
    const week = workWeek("2026-11-30", days, 32 * 60);
    expect(week.days.map((d) => d.work?.minutes ?? 0)).toEqual([0, 480, 0, 600, 0, 0, 0]);
    expect(week.minutes).toBe(1080);
    expect(week.balance).toBe(1080 - 1920);
    expect(workWeek("2026-11-30", days, null).balance).toBeNull();
    expect(recentWeeks("2026-12-03", 3)).toEqual(["2026-11-30", "2026-11-23", "2026-11-16"]);
  });

  it("writes hours the way a time sheet does", () => {
    expect(formatHours(468)).toBe("7:48 h");
    expect(formatHours(5)).toBe("0:05 h");
    expect(formatBalance(200)).toBe("+3:20 h");
    expect(formatBalance(-70)).toBe("−1:10 h");
    expect(formatBalance(0)).toBe("±0:00 h");
    expect(parseHours("40")).toBe(2400);
    expect(parseHours("32,5")).toBe(1950);
    expect(parseHours("7:30 h")).toBe(450);
    expect(parseHours("")).toBeNull();
    expect(parseHours("abc")).toBeNull();
  });

  it("turns a day's rows into stretches and back – past midnight, running, or not at all", () => {
    const rows = rowsToSessions(
      "2026-12-01",
      [
        { id: "a", start: 510, end: 720 },
        { start: 765, end: null },
      ],
      20,
    )!;
    expect(rows).toEqual([
      { id: "a", started_at: at("2026-12-01", "08:30"), ended_at: at("2026-12-01", "12:00"), break_minutes: 20 },
      { started_at: at("2026-12-01", "12:45"), ended_at: null, break_minutes: 0 },
    ]);
    const night = rowsToSessions("2026-12-01", [{ start: 22 * 60, end: 26 * 60 }], 0)!;
    expect(night[0].ended_at).toBe(at("2026-12-02", "02:00"));
    expect(sessionsToRows("2026-12-01", [{ id: "n", ...night[0] }, session("r", "2026-12-01", "23:00", null)])).toEqual(
      [
        { id: "n", start: 1320, end: 1560 },
        { id: "r", start: 1380, end: null },
      ],
    );
    // Only the last stretch may still run, stretches don't overlap, and none runs past a day.
    expect(
      rowsProblem([
        { start: 480, end: null },
        { start: 780, end: 840 },
      ]),
    ).toBe("running");
    expect(
      rowsProblem([
        { start: 480, end: 720 },
        { start: 660, end: 840 },
      ]),
    ).toBe("order");
    expect(rowsProblem([{ start: 480, end: 480 }])).toBe("order");
    expect(rowsProblem([{ start: 60, end: 1600 }])).toBe("long");
    expect(rowsToSessions("2026-12-01", [{ start: 480, end: 470 }], 0)).toBeNull();
  });

  it("keeps clock times right across a change of the clocks", () => {
    const [s] = rowsToSessions("2026-10-25", [{ start: 60, end: 300 }], 0)!;
    expect(new Date(s.started_at).getHours()).toBe(1);
    expect(new Date(s.ended_at!).getHours()).toBe(5);
  });

  it("knows the days surely off: weekends and public holidays, not half days", () => {
    expect(isDayOff("2026-12-05", "BY")).toBe(true); // Saturday
    expect(isDayOff("2026-12-25", "BY")).toBe(true); // Christmas
    expect(isDayOff("2026-12-24", "BY")).toBe(false); // Christmas Eve: often half, so shown
    expect(isDayOff("2026-11-18", "BY")).toBe(false); // Repentance Day: a workday in Bavaria
    expect(isDayOff("2026-12-01", "BY")).toBe(false);
  });
});
