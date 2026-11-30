/**
 * Work time: stretches clocked in and out, summed per day and per week. A day is the
 * day a stretch started on (local time); gaps between a day's stretches are its breaks,
 * and a break forgotten to clock is taken off as minutes.
 */

import { addDays, type DayKey, fromDayKey, startOfWeek, toDayKey, weekdayIndex } from "./date";
import { calendarDayOf, type HolidayRegion } from "./holidays";

export type WorkSession = {
  id: string;
  started_at: string;
  ended_at: string | null;
  break_minutes: number;
};

export type WorkDay = {
  day: DayKey;
  /** Oldest first. */
  sessions: WorkSession[];
  /** Worked, breaks taken off. */
  minutes: number;
  /** Gaps between the stretches plus the minutes taken off. */
  breakMinutes: number;
  start: Date;
  /** Empty while clocked in. */
  end: Date | null;
  running: boolean;
};

const MINUTE = 60_000;

/** How long a stretch went (until now while it runs), its break taken off. */
export function sessionMinutes(session: WorkSession, now: Date): number {
  const start = new Date(session.started_at).getTime();
  const end = session.ended_at ? new Date(session.ended_at).getTime() : now.getTime();
  return Math.max(0, Math.floor((end - start) / MINUTE) - session.break_minutes);
}

export function sessionDay(session: WorkSession): DayKey {
  return toDayKey(new Date(session.started_at));
}

/** The stretch still running, if any. */
export function openSession<T extends WorkSession>(sessions: readonly T[] | undefined): T | null {
  return sessions?.find((s) => !s.ended_at) ?? null;
}

/** Every day with work on it. */
export function workDays(sessions: readonly WorkSession[], now: Date): Map<DayKey, WorkDay> {
  const byDay = new Map<DayKey, WorkSession[]>();
  for (const s of [...sessions].sort((a, b) => a.started_at.localeCompare(b.started_at))) {
    const day = sessionDay(s);
    byDay.set(day, [...(byDay.get(day) ?? []), s]);
  }
  const days = new Map<DayKey, WorkDay>();
  for (const [day, list] of byDay) {
    let gaps = 0;
    for (let i = 1; i < list.length; i++) {
      const previousEnd = list[i - 1].ended_at;
      if (previousEnd) {
        gaps += Math.max(0, Math.floor((Date.parse(list[i].started_at) - Date.parse(previousEnd)) / MINUTE));
      }
    }
    const last = list[list.length - 1];
    const running = list.some((s) => !s.ended_at);
    days.set(day, {
      day,
      sessions: list,
      minutes: list.reduce((sum, s) => sum + sessionMinutes(s, now), 0),
      breakMinutes: gaps + list.reduce((sum, s) => sum + s.break_minutes, 0),
      start: new Date(list[0].started_at),
      end: running || !last.ended_at ? null : new Date(last.ended_at),
      running,
    });
  }
  return days;
}

export type WorkWeek = {
  /** Its Monday. */
  week: DayKey;
  /** Monday to Sunday; empty where nothing was worked. */
  days: { day: DayKey; work: WorkDay | null }[];
  minutes: number;
  /** What it should have had – set per week, or none. */
  target: number | null;
  /** Worked minus target (overtime is positive). */
  balance: number | null;
};

export function workWeek(week: DayKey, days: Map<DayKey, WorkDay>, target: number | null | undefined): WorkWeek {
  const list = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(week, i);
    return { day, work: days.get(day) ?? null };
  });
  const minutes = list.reduce((sum, d) => sum + (d.work?.minutes ?? 0), 0);
  const goal = target ?? null;
  return { week, days: list, minutes, target: goal, balance: goal === null ? null : minutes - goal };
}

/** The weeks from `from`'s week back to `count` weeks, newest first. */
export function recentWeeks(from: DayKey, count: number): DayKey[] {
  const monday = startOfWeek(from);
  return Array.from({ length: count }, (_, i) => addDays(monday, -7 * i));
}

/** 468 → "7:48 h" – the way a time sheet shows it. */
export function formatHours(minutes: number): string {
  const total = Math.round(Math.abs(minutes));
  return `${minutes < 0 ? "−" : ""}${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")} h`;
}

/** Over- or undertime: "+3:20 h", "−1:10 h", "±0:00 h". */
export function formatBalance(minutes: number): string {
  if (Math.round(minutes) === 0) return "±0:00 h";
  return minutes > 0 ? `+${formatHours(minutes)}` : formatHours(minutes);
}

/** "40", "32.5", "7:30" → minutes; null for anything else. */
export function parseHours(value: string): number | null {
  const text = value.trim().replace(/\s*h$/i, "");
  if (!text) return null;
  if (/^\d{1,3}:\d{2}$/.test(text)) {
    const [h, m] = text.split(":").map(Number);
    return m < 60 ? h * 60 + m : null;
  }
  if (!/^\d{1,3}([.,]\d+)?$/.test(text)) return null;
  return Math.round(Number(text.replace(",", ".")) * 60);
}

/** A day's stretch in the editor: minutes from its midnight (past 24:00 runs into the next day). */
export type WorkRow = { id?: string; start: number; end: number | null };

export type WorkRowProblem = "order" | "running" | "long";

/** What's wrong with a day's rows, if anything: an end before its start or the previous end, a stretch over 24 h. */
export function rowsProblem(rows: readonly WorkRow[]): WorkRowProblem | null {
  let previousEnd = -Infinity;
  for (const [i, row] of rows.entries()) {
    if (row.end === null && i !== rows.length - 1) return "running";
    if (row.start < previousEnd || (row.end !== null && row.end <= row.start)) return "order";
    if (row.end !== null && row.end - row.start > 24 * 60) return "long";
    previousEnd = row.end ?? Infinity;
  }
  return null;
}

/**
 * Turns a day's rows into stretches; the minutes taken off go on the first one. An
 * empty end keeps the last stretch running. Null when the rows don't fit together.
 */
export function rowsToSessions(
  day: DayKey,
  rows: readonly WorkRow[],
  breakMinutes: number,
): { id?: string; started_at: string; ended_at: string | null; break_minutes: number }[] | null {
  if (rowsProblem(rows)) return null;
  const base = fromDayKey(day);
  // Clock times on that day (past 24:00 the next one) – right across a change of the clocks, too.
  const at = (minutes: number) =>
    new Date(base.getFullYear(), base.getMonth(), base.getDate(), 0, minutes).toISOString();
  return rows.map((row, i) => ({
    ...(row.id ? { id: row.id } : {}),
    started_at: at(row.start),
    ended_at: row.end === null ? null : at(row.end),
    break_minutes: i === 0 ? Math.max(0, Math.min(720, Math.round(breakMinutes))) : 0,
  }));
}

/** A day's stretches as editor rows (minutes from the day's midnight). */
export function sessionsToRows(day: DayKey, sessions: readonly WorkSession[]): WorkRow[] {
  const midnight = fromDayKey(day);
  const minutes = (iso: string) => {
    const d = new Date(iso);
    return Math.round(diffDays(d, midnight) * 24 * 60 + d.getHours() * 60 + d.getMinutes());
  };
  return sessions.map((s) => ({
    id: s.id,
    start: minutes(s.started_at),
    end: s.ended_at ? minutes(s.ended_at) : null,
  }));
}

/** Whole calendar days from `midnight` to `date`'s day. */
function diffDays(date: Date, midnight: Date): number {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((day.getTime() - midnight.getTime()) / 86_400_000);
}

/** Surely not a workday: a weekend, or a public holiday off in that state (a half day isn't). */
export function isDayOff(day: DayKey, region: HolidayRegion): boolean {
  return weekdayIndex(day) >= 5 || calendarDayOf(day, region)?.work === "off";
}
