import { addDays, type DayKey, fromDayKey, toDayKey } from "./date";

/**
 * Supplements: a plan (what, when, how many – per season, some every other day) and a
 * reminder on Home for the morning and the evening, ticked off once taken. The plan lives
 * in the account (it's personal); it's pasted in as JSON, e.g. made by an AI from the
 * labels – see `SUPPLEMENT_FORMAT`.
 */

export type SupplementSlot = "morning" | "evening";
export type Season = "winter" | "summer";

export type Supplement = {
  id: string;
  name: string;
  /** One line under the name, e.g. "Fish oil, triglyceride form". */
  kind?: string;
  what?: string;
  why?: string;
  /** How it's taken, in words. */
  intake?: string;
  /** Anything to watch out for. */
  note?: string;
  /** The label's table: its header and rows. */
  label?: { title?: string; head: string[]; rows: string[][] };
  /** Only when needed (not part of the daily plan). */
  asNeeded?: boolean;
};

export type Dose = {
  item: string;
  slot: SupplementSlot;
  count: number;
  /** Both seasons when left out. */
  seasons?: Season[];
  /** Only on every other day – the same days for all of them. */
  everyOtherDay?: boolean;
};

export type SupplementPlan = {
  title?: string;
  /** Said once on top, e.g. "Take everything right after a meal". */
  general?: string;
  /** Months (1–12) that count as winter; the others are summer. */
  winterMonths: number[];
  items: Supplement[];
  doses: Dose[];
  /** Small print at the end (abbreviations, sources). */
  footnotes?: string;
};

export type SupplementPrefs = {
  plan: SupplementPlan | null;
  /** Supplements not at home just now: left out of the reminders. */
  away: string[];
  /** From when (minutes after midnight) the morning's and the evening's reminder show. */
  morningFrom: number;
  eveningFrom: number;
  /** What was ticked off, per day (a few days kept). */
  taken: Record<DayKey, SupplementSlot[]>;
};

export const DEFAULT_SUPPLEMENTS: SupplementPrefs = {
  plan: null,
  away: [],
  morningFrom: 4 * 60,
  eveningFrom: 18 * 60,
  taken: {},
};

const DEFAULT_WINTER = [10, 11, 12, 1, 2, 3];
const KEEP_DAYS = 14;

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** A plan from pasted JSON (a code block around it is fine) – or why it can't be read. */
export function readPlan(input: unknown): { plan: SupplementPlan } | { problem: string } {
  let value = input;
  if (typeof input === "string") {
    const json =
      input
        .replace(/^[\s\S]*?```(?:json)?\s*/i, "")
        .replace(/```[\s\S]*$/, "")
        .trim() || input.trim();
    try {
      value = JSON.parse(json);
    } catch {
      return { problem: "That isn't JSON – paste the whole block." };
    }
  }
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const items: Supplement[] = (Array.isArray(v.items) ? v.items : []).flatMap((raw): Supplement[] => {
    const i = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const id = text(i.id);
    const name = text(i.name);
    if (!id || !name) return [];
    const l = (i.label && typeof i.label === "object" ? i.label : null) as Record<string, unknown> | null;
    const head = Array.isArray(l?.head) ? l.head.map(String) : [];
    const rows = Array.isArray(l?.rows) ? l.rows.filter(Array.isArray).map((r: unknown[]) => r.map(String)) : [];
    return [
      {
        id,
        name,
        kind: text(i.kind),
        what: text(i.what),
        why: text(i.why),
        intake: text(i.intake),
        note: text(i.note),
        label: rows.length ? { title: text(l?.title), head, rows } : undefined,
        asNeeded: i.asNeeded === true || undefined,
      },
    ];
  });
  if (items.length === 0) return { problem: "No supplements in it (each needs an id and a name)." };
  const ids = new Set(items.map((i) => i.id));
  const doses: Dose[] = (Array.isArray(v.doses) ? v.doses : []).flatMap((raw): Dose[] => {
    const d = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const item = text(d.item);
    if (!item || !ids.has(item) || (d.slot !== "morning" && d.slot !== "evening")) return [];
    const seasons = Array.isArray(d.seasons)
      ? d.seasons.filter((s): s is Season => s === "winter" || s === "summer")
      : undefined;
    return [
      {
        item,
        slot: d.slot,
        count: typeof d.count === "number" && d.count > 0 ? d.count : 1,
        seasons: seasons?.length ? seasons : undefined,
        everyOtherDay: d.everyOtherDay === true || undefined,
      },
    ];
  });
  const winterMonths = Array.isArray(v.winterMonths)
    ? v.winterMonths.filter((m): m is number => Number.isInteger(m) && m >= 1 && m <= 12)
    : [];
  return {
    plan: {
      title: text(v.title),
      general: text(v.general),
      winterMonths: winterMonths.length ? winterMonths : DEFAULT_WINTER,
      items,
      doses,
      footnotes: text(v.footnotes),
    },
  };
}

export function parseSupplements(value: unknown): SupplementPrefs {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const read = v.plan ? readPlan(v.plan) : null;
  const minutes = (m: unknown, fallback: number) => (typeof m === "number" && m >= 0 && m < 24 * 60 ? m : fallback);
  const taken: Record<DayKey, SupplementSlot[]> = {};
  if (v.taken && typeof v.taken === "object") {
    for (const [day, slots] of Object.entries(v.taken as Record<string, unknown>)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && Array.isArray(slots))
        taken[day] = slots.filter((s): s is SupplementSlot => s === "morning" || s === "evening");
    }
  }
  return {
    plan: read && "plan" in read ? read.plan : null,
    away: Array.isArray(v.away) ? v.away.map(String) : [],
    morningFrom: minutes(v.morningFrom, DEFAULT_SUPPLEMENTS.morningFrom),
    eveningFrom: minutes(v.eveningFrom, DEFAULT_SUPPLEMENTS.eveningFrom),
    taken,
  };
}

export function seasonOf(plan: SupplementPlan, day: DayKey): Season {
  return plan.winterMonths.includes(fromDayKey(day).getMonth() + 1) ? "winter" : "summer";
}

/**
 * "Every other day", strictly alternating whatever the month: the days since 1 January 1970
 * (the local date) – an even count is such a day.
 */
export function isOtherDay(day: DayKey): boolean {
  const [y, m, d] = day.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000) % 2 === 0;
}

export type DueDose = { item: Supplement; count: number; everyOtherDay: boolean };

/** What to take in that slot on that day (what isn't at home left out). */
export function dosesFor(
  plan: SupplementPlan,
  day: DayKey,
  slot: SupplementSlot,
  away: string[] = [],
  season: Season = seasonOf(plan, day),
): DueDose[] {
  const other = isOtherDay(day);
  return plan.doses.flatMap((dose) => {
    const item = plan.items.find((i) => i.id === dose.item);
    if (!item || away.includes(item.id) || dose.slot !== slot) return [];
    if (dose.seasons && !dose.seasons.includes(season)) return [];
    if (dose.everyOtherDay && !other) return [];
    return [{ item, count: dose.count, everyOtherDay: dose.everyOtherDay === true }];
  });
}

/** The plan's day: it starts with the morning's reminder – late at night is still the evening before. */
export function supplementDay(now: Date, morningFrom: number): DayKey {
  const today = toDayKey(now);
  return now.getHours() * 60 + now.getMinutes() < morningFrom ? addDays(today, -1) : today;
}

/**
 * The reminder open right now: the morning's from its time on, then the evening's (which
 * takes over – one at a time), each until ticked off.
 */
export function dueSlots(prefs: SupplementPrefs, now: Date): { day: DayKey; slots: SupplementSlot[] } {
  const day = supplementDay(now, prefs.morningFrom);
  if (!prefs.plan) return { day, slots: [] };
  const minutes = now.getHours() * 60 + now.getMinutes();
  // Past midnight (before the morning's time) it's still the evening.
  const evening = day !== toDayKey(now) || minutes >= prefs.eveningFrom;
  const taken = prefs.taken[day] ?? [];
  const slots = (["morning", "evening"] as const).filter(
    (slot) =>
      (slot === "evening") === evening &&
      !taken.includes(slot) &&
      dosesFor(prefs.plan!, day, slot, prefs.away).length > 0,
  );
  return { day, slots };
}

/** Ticked off (or back): the day's slots, and only the last couple of weeks kept. */
export function withTaken(
  taken: SupplementPrefs["taken"],
  day: DayKey,
  slot: SupplementSlot,
  done: boolean,
): SupplementPrefs["taken"] {
  const keepFrom = addDays(day, -KEEP_DAYS);
  const next: SupplementPrefs["taken"] = {};
  for (const [d, slots] of Object.entries(taken)) if (d >= keepFrom) next[d] = slots;
  const slots = new Set(next[day] ?? []);
  if (done) slots.add(slot);
  else slots.delete(slot);
  next[day] = [...slots];
  return next;
}

/** "1× Omega-3" – always with the count, so it's sure how many. */
export function doseLabel(dose: { item: Supplement; count: number }): string {
  return `${dose.count}× ${dose.item.name}`;
}

/** At a glance: the time of day and the season as a small picture. */
export const SLOT_EMOJI: Record<SupplementSlot, string> = { morning: "🌅", evening: "🌙" };
export const SEASON_EMOJI: Record<Season, string> = { winter: "❄️", summer: "☀️" };

/** For an AI: the format of a plan, to make one from labels and a schedule. */
export const SUPPLEMENT_FORMAT = `Turn my supplement plan into this JSON (English, short; keep the label tables as they are). Answer with the JSON only.
{
  "title": "Supplement plan",
  "general": "Take everything right after a meal.",
  "winterMonths": [10, 11, 12, 1, 2, 3],
  "items": [
    {
      "id": "omega3",
      "name": "Omega-3",
      "kind": "Fish oil + vitamin E",
      "what": "What it is and does.",
      "why": "Why I take it.",
      "intake": "1 capsule in the morning, 1 in the evening.",
      "note": "Anything to watch out for.",
      "label": { "title": "Per daily dose (2 capsules)", "head": ["Content", "Amount", "NRV"], "rows": [["EPA", "360 mg", "–"]] },
      "asNeeded": false
    }
  ],
  "doses": [
    { "item": "omega3", "slot": "morning", "count": 1 },
    { "item": "omega3", "slot": "evening", "count": 1, "seasons": ["winter"], "everyOtherDay": false }
  ],
  "footnotes": "NRV = nutrient reference value."
}
"slot" is "morning" or "evening"; "seasons" is ["winter"], ["summer"] or left out for both; "everyOtherDay": true for every other day (all on the same days). Things taken only when needed: "asNeeded": true and no doses.`;
