"use client";

import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useWorkSessions, useWorkWeeks } from "@/data/work";
import { useNow } from "@/hooks/use-now";
import { useSwipe } from "@/hooks/use-swipe";
import { useToday } from "@/hooks/use-today";
import {
  addDays,
  type DayKey,
  diffInDays,
  formatDayMonthShort,
  formatTime,
  formatWeekdayShort,
  fromDayKey,
  isDayKey,
  isoWeek,
  startOfWeek,
} from "@/lib/date";
import { SELECTED_DAY, TODAY_COLOR, TONE_STYLES } from "@/lib/tones";
import { cn } from "@/lib/utils";
import { formatBalance, formatHours, recentWeeks, type WorkDay, workDays, workWeek } from "@/lib/work-time";
import { ClockCard } from "./clock-card";
import { WeekTargetSheet, WorkDaySheet } from "./work-sheets";

const PAGE_WEEKS = 8;
/** A full bar under a day: 10 hours. */
const BAR_FULL = 10 * 60;

/** Back to where it was opened from (the planner or Home); opened directly, to the planner. */
function useBack() {
  const router = useRouter();
  return () => {
    if (window.history.length > 1 && window.history.state) router.back();
    else router.replace("/planner");
  };
}

/**
 * Work time, a level below the planner: every week with its days – when, how long, the
 * breaks – and its sum against the hours it should have had (set per week, since
 * holidays and days off change it). A day opens to change its times.
 */
export function WorkView({ requestedDay }: { requestedDay?: string }) {
  const today = useToday();
  const now = useNow("minute");
  const back = useBack();
  const swipe = useSwipe((direction) => direction === -1 && back());
  const focus = requestedDay && isDayKey(requestedDay) ? requestedDay : null;
  const focusWeek = focus ? startOfWeek(focus) : null;
  const [count, setCount] = useState(PAGE_WEEKS);
  const [editing, setEditing] = useState<DayKey | null>(null);
  const [targetWeek, setTargetWeek] = useState<DayKey | null>(null);
  const [toggled, setToggled] = useState<DayKey[]>([]);

  // Opened at a day further back: show enough weeks to reach it.
  const needed = today && focus ? Math.floor(diffInDays(startOfWeek(today), startOfWeek(focus)) / 7) + 1 : 0;
  const shown = Math.max(count, needed);
  const weeks = today ? recentWeeks(today, shown) : [];
  const from = weeks.length ? weeks[weeks.length - 1] : null;
  const sessions = useWorkSessions(from);
  const targets = useWorkWeeks();

  const days = useMemo(
    () => (sessions.data && now ? workDays(sessions.data, now) : new Map<DayKey, WorkDay>()),
    [sessions.data, now],
  );
  const targetOf = (week: DayKey) => targets.data?.find((t) => t.week === week)?.target_minutes ?? null;
  const list = weeks.map((week) => workWeek(week, days, targetOf(week)));
  const counted = list.filter((w) => w.balance !== null);
  const balance = counted.reduce((sum, w) => sum + (w.balance ?? 0), 0);

  // Opened at a day of an earlier week: once there, as the weeks show – never again while
  // looking around (a save or a change from elsewhere refetches them).
  const scrolled = useRef(false);
  const loaded = Boolean(sessions.data);
  useEffect(() => {
    if (!focus || !loaded || scrolled.current || !today) return;
    scrolled.current = true;
    if (startOfWeek(focus) === startOfWeek(today)) return;
    document.getElementById(`week-${startOfWeek(focus)}`)?.scrollIntoView({ block: "start" });
  }, [focus, loaded, today]);

  return (
    <div className="[touch-action:pan-y]" {...swipe}>
      <PageHeader
        title={
          <button
            type="button"
            onClick={back}
            aria-label="Back to the planner"
            className="-ml-2 flex items-center gap-1 rounded-2xl pr-2 transition-colors hover:bg-surface-hover active:bg-surface-hover"
          >
            <ChevronLeft className="size-7 shrink-0 text-muted" />
            Work time
          </button>
        }
        subtitle="Clocked hours – day by day, week by week"
      />
      <PageBody className="flex max-w-3xl flex-col gap-4">
        <ClockCard onOpenDay={setEditing} />
        {counted.length > 0 && (
          <Card className="flex-row items-center gap-3 px-5 py-4">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold tracking-wide text-faint uppercase">Balance</p>
              <p className="truncate text-sm text-muted">
                {counted.length === 1 ? "1 week" : `${counted.length} weeks`} with set hours, of the ones shown
              </p>
            </div>
            <p className={cn("text-2xl font-semibold tabular", balanceColor(balance))}>{formatBalance(balance)}</p>
          </Card>
        )}

        {!today || sessions.isPending
          ? Array.from({ length: 2 }, (_, i) => <div key={i} className="skeleton h-72 rounded-(--radius-card)" />)
          : list.map((week) => {
              // The newest week is open (and the one of a day opened from the planner); any
              // other opens on a tap – and each folds away again.
              const open = (week.week === weeks[0] || week.week === focusWeek) !== toggled.includes(week.week);
              const dates = `${formatDayMonthShort(fromDayKey(week.week))} – ${formatDayMonthShort(fromDayKey(addDays(week.week, 6)))}`;
              return (
                <Card
                  key={week.week}
                  id={`week-${week.week}`}
                  // Clipped: the header's highlight runs to the card's own rounded edge.
                  className={cn("scroll-mt-4 overflow-hidden", open && "pb-2")}
                >
                  <h2>
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() =>
                        setToggled((list) =>
                          list.includes(week.week) ? list.filter((w) => w !== week.week) : [...list, week.week],
                        )
                      }
                      className="flex min-h-14 w-full items-center gap-2 pr-5 pl-3.5 text-left transition-colors hover:bg-surface-hover active:bg-surface-hover"
                    >
                      <ChevronRight
                        className={cn(
                          "size-5 shrink-0 text-faint transition-transform duration-200",
                          open && "rotate-90",
                        )}
                      />
                      <span className="shrink-0 font-semibold whitespace-nowrap">
                        {/* Folded, beside its balance and hours: short. Open, there's room. */}
                        {open ? "Week " : "W"}
                        {isoWeek(week.week)}
                      </span>
                      <span className="min-w-0 truncate text-sm text-faint">{dates}</span>
                      <span className="ml-auto flex shrink-0 items-center gap-2">
                        {!open && week.balance !== null && (
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-xs font-semibold tabular",
                              balanceChip(week.balance),
                            )}
                          >
                            {formatBalance(week.balance)}
                          </span>
                        )}
                        {week.minutes > 0 || open ? (
                          <span className={cn("font-semibold tabular", open && "text-lg")}>
                            {formatHours(week.minutes)}
                          </span>
                        ) : (
                          <span className="text-sm text-faint">No time</span>
                        )}
                      </span>
                    </button>
                  </h2>
                  {open && (
                    <>
                      <button
                        type="button"
                        onClick={() => setTargetWeek(week.week)}
                        aria-label={`Week ${isoWeek(week.week)}: hours it should have`}
                        className="mx-3 flex min-h-10 items-center gap-2 rounded-xl px-2 text-sm transition-colors hover:bg-surface-hover active:bg-surface-hover"
                      >
                        {week.target === null ? (
                          <span className="flex items-center gap-1.5 text-faint">
                            <Plus className="size-4" /> Hours it should have
                          </span>
                        ) : (
                          <>
                            <span className="text-muted">of {formatHours(week.target)}</span>
                            <span
                              className={cn(
                                "rounded-full px-2 py-0.5 font-semibold tabular",
                                balanceChip(week.balance!),
                              )}
                            >
                              {formatBalance(week.balance!)}
                            </span>
                          </>
                        )}
                      </button>
                      <ul className="mt-1 flex flex-col px-2">
                        {week.days
                          // The working week always; a weekend day when it had work (or is today).
                          .filter((d, i) => i < 5 || d.work || d.day === today)
                          .map(({ day, work }) => (
                            <li key={day}>
                              <DayRow
                                day={day}
                                work={work}
                                isToday={day === today}
                                future={today !== null && day > today}
                                focused={day === focus}
                                onOpen={() => setEditing(day)}
                              />
                            </li>
                          ))}
                      </ul>
                    </>
                  )}
                </Card>
              );
            })}

        {today && !sessions.isPending && (
          <Button variant="ghost" className="self-center" onClick={() => setCount(shown + PAGE_WEEKS)}>
            Show earlier weeks
          </Button>
        )}
      </PageBody>

      <WorkDaySheet
        day={editing}
        work={editing ? (days.get(editing) ?? null) : null}
        onClose={() => setEditing(null)}
      />
      <WeekTargetSheet
        week={targetWeek}
        target={targetWeek ? targetOf(targetWeek) : null}
        onClose={() => setTargetWeek(null)}
      />
    </div>
  );
}

function DayRow({
  day,
  work,
  isToday,
  future,
  focused,
  onOpen,
}: {
  day: DayKey;
  work: WorkDay | null;
  isToday: boolean;
  future: boolean;
  focused: boolean;
  onOpen: () => void;
}) {
  const date = fromDayKey(day);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${formatWeekdayShort(date)} ${formatDayMonthShort(date)}: ${work ? formatHours(work.minutes) : "no time"}`}
      className={cn(
        "flex w-full flex-col gap-1.5 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-surface-hover active:bg-surface-hover",
        // The picked day, framed like everywhere else.
        focused && SELECTED_DAY,
        future && !work && "opacity-55",
      )}
    >
      <span className="flex w-full items-baseline gap-2">
        <span className={cn("w-[5.5rem] shrink-0 text-sm font-medium", isToday && TODAY_COLOR)}>
          {formatWeekdayShort(date)} {formatDayMonthShort(date)}
        </span>
        <span className="min-w-0 flex-1 truncate text-xs text-faint">
          {work ? (
            <>
              {formatTime(work.start)} –{" "}
              {work.end ? formatTime(work.end) : <span className="text-emerald-600 dark:text-emerald-300">now</span>}
              {work.breakMinutes > 0 && <> · break {formatHours(work.breakMinutes)}</>}
            </>
          ) : null}
        </span>
        <span className={cn("shrink-0 text-sm font-semibold tabular", !work && "font-normal text-faint")}>
          {work ? formatHours(work.minutes) : "–"}
        </span>
      </span>
      {work && (
        <span className="h-1 w-full overflow-hidden rounded-full bg-fg/6">
          <span
            className={cn(
              "block h-full rounded-full",
              work.running
                ? "animate-pulse bg-emerald-500/70 dark:bg-emerald-300/70"
                : "bg-emerald-500/75 dark:bg-emerald-300/75",
            )}
            style={{ width: `${Math.min(100, (work.minutes / BAR_FULL) * 100)}%` }}
          />
        </span>
      )}
    </button>
  );
}

/** Overtime green, undertime rose – neither a warning: it's yours to balance. */
function balanceColor(minutes: number) {
  if (Math.round(minutes) === 0) return "text-muted";
  return minutes > 0 ? TONE_STYLES.emerald.text : TONE_STYLES.rose.text;
}

function balanceChip(minutes: number) {
  if (Math.round(minutes) === 0) return "bg-fg/6 text-muted";
  return minutes > 0
    ? cn(TONE_STYLES.emerald.soft, TONE_STYLES.emerald.text)
    : cn(TONE_STYLES.rose.soft, TONE_STYLES.rose.text);
}
