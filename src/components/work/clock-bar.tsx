"use client";

import { Timer } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { AppLink } from "@/components/shell/app-link";
import { newId } from "@/data/core";
import { useClockIn, useClockOut, useSaveWorkDay, useWorkSessions } from "@/data/work";
import { useNow } from "@/hooks/use-now";
import { useToday } from "@/hooks/use-today";
import { useSettings } from "@/data/settings";
import { type DayKey, formatTime, formatWeekdayShort, startOfWeek } from "@/lib/date";
import { TONE_STYLES } from "@/lib/tones";
import { cn } from "@/lib/utils";
import { formatHours, isDayOff, openSession, sessionDay, workDays } from "@/lib/work-time";

/** Clocked in this long, it was probably forgotten: amber, and a look at the day instead. */
const FORGOTTEN_MINUTES = 14 * 60;

/** The overview of a day's week, opened at that day. */
export function workHref(day?: string) {
  return day ? `/planner/work?day=${day}` : "/planner/work";
}

/**
 * Clocking in and out, right on Home – as tall as the search. The left part says how
 * the day goes and opens the overview; the button stamps (yellow in, red out), with a
 * wave across the bar and an "Undo" for a slip.
 */
export function ClockBar({ className }: { className?: string }) {
  const today = useToday();
  const now = useNow("minute");
  const sessions = useWorkSessions(today ? startOfWeek(today) : null);
  const clockIn = useClockIn();
  const clockOut = useClockOut();
  const saveDay = useSaveWorkDay();
  const [wave, setWave] = useState<{ key: number; in: boolean } | null>(null);

  const ready = Boolean(today && now && sessions.data);
  const running = openSession(sessions.data);
  const days = now && sessions.data ? workDays(sessions.data, now) : null;
  const todayWork = today ? days?.get(today) : undefined;
  const weekMinutes = days ? [...days.values()].reduce((sum, d) => sum + d.minutes, 0) : 0;
  const runningMinutes = running && now ? Math.floor((now.getTime() - Date.parse(running.started_at)) / 60_000) : 0;
  const forgotten = running !== null && runningMinutes >= FORGOTTEN_MINUTES;
  const since = running ? new Date(running.started_at) : null;
  const { settings } = useSettings();

  const stamp = () => {
    if (!ready) return;
    const at = new Date();
    if (running) {
      clockOut.mutate({ id: running.id, at: at.toISOString() });
      toast(`Clocked out at ${formatTime(at)}`, {
        description: `${formatHours(todayWork?.minutes ?? runningMinutes)} today`,
        action: { label: "Undo", onClick: () => clockOut.mutate({ id: running.id, at: null }) },
      });
    } else {
      const id = newId();
      clockIn.mutate({ id, at: at.toISOString() });
      toast(`Clocked in at ${formatTime(at)}`, {
        action: { label: "Undo", onClick: () => saveDay.mutate({ remove: [id], rows: [] }) },
      });
    }
    setWave({ key: at.getTime(), in: !running });
  };

  const status = !ready ? null : running ? (
    forgotten && since ? (
      <span className="truncate text-amber-600 dark:text-amber-300">
        Still clocked in since {formatWeekdayShort(since)} {formatTime(since)}?
      </span>
    ) : (
      <>
        <span className="relative mr-0.5 flex size-2.5 shrink-0">
          <span className="absolute inset-0 animate-ping rounded-full bg-rose-500/60 dark:bg-rose-300/60" />
          <span className="relative size-2.5 rounded-full bg-rose-500 dark:bg-rose-300" />
        </span>
        <span className="font-semibold tabular">{formatHours(todayWork?.minutes ?? runningMinutes)}</span>
        <span className="truncate text-faint">today · since {since ? formatTime(since) : ""}</span>
      </>
    )
  ) : (
    <>
      <Timer className={cn("size-[18px] shrink-0", TONE_STYLES.yellow.text)} />
      {todayWork ? (
        <span className="truncate">
          <span className="font-semibold tabular">{formatHours(todayWork.minutes)}</span>
          <span className="text-faint"> today · week {formatHours(weekMinutes)}</span>
        </span>
      ) : (
        <span className="truncate text-muted">
          Work{weekMinutes > 0 && <span className="text-faint"> · week {formatHours(weekMinutes)}</span>}
        </span>
      )}
    </>
  );

  // A day surely off (weekend, public holiday – not a half day): out of the way, unless
  // clocked in or worked on today anyway.
  if (today && settings.planner.hideClockOnDaysOff && isDayOff(today, settings.calendar.region)) {
    if (!sessions.data || (!running && !todayWork)) return null;
  }

  return (
    <div
      data-clock={running ? "in" : "out"}
      className={cn(
        "relative flex h-12 items-center overflow-hidden rounded-2xl border border-line bg-surface-strong shadow-(--shadow-card)",
        className,
      )}
    >
      {/* The stamp's wave: from the button across the bar, in the new state's colour. */}
      <AnimatePresence>
        {wave && (
          <motion.span
            key={wave.key}
            aria-hidden
            className={cn(
              "pointer-events-none absolute top-1/2 right-12 size-[40rem] translate-x-1/2 -translate-y-1/2 rounded-full",
              wave.in ? "bg-yellow-400/35 dark:bg-yellow-300/25" : "bg-rose-500/30 dark:bg-rose-300/22",
            )}
            initial={{ scale: 0, opacity: 1 }}
            animate={{ scale: 1, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.7, ease: "easeOut" }}
            onAnimationComplete={() => setWave(null)}
          />
        )}
      </AnimatePresence>
      <AppLink
        href={workHref(forgotten && running ? sessionDay(running) : undefined)}
        aria-label="Work time"
        className="relative flex h-full min-w-0 flex-1 items-center gap-2 pr-2 pl-4 text-[0.95rem]"
      >
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={running ? "in" : "out"}
            className="flex min-w-0 items-center gap-2"
            initial={{ y: 10, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -10, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
          >
            {status ?? <span className="skeleton h-3 w-32" />}
          </motion.span>
        </AnimatePresence>
      </AppLink>
      {forgotten && running ? (
        // Not a wrong yes: an end a day later wouldn't be the real one – set it in the day.
        <AppLink
          href={workHref(sessionDay(running))}
          className="relative mr-1 grid h-10 place-items-center rounded-xl bg-amber-500/16 px-4 text-sm font-semibold text-amber-700 dark:text-amber-300"
        >
          Set end
        </AppLink>
      ) : (
        <motion.button
          type="button"
          disabled={!ready}
          onClick={stamp}
          whileTap={{ scale: 0.9 }}
          transition={{ type: "spring", stiffness: 600, damping: 18 }}
          className={cn(
            "ui-action relative mr-1 h-10 min-w-[6.5rem] rounded-xl px-4 text-sm font-semibold transition-colors disabled:opacity-45",
            running ? TONE_STYLES.rose.solid : TONE_STYLES.yellow.solid,
          )}
        >
          {running ? "Clock out" : "Clock in"}
        </motion.button>
      )}
    </div>
  );
}

/**
 * The planner's day: how long was worked on it (running: so far), as a chip that opens
 * the work overview at that day. Nothing on a day without work.
 */
export function WorkDayChip({ day, className }: { day: DayKey; className?: string }) {
  const now = useNow("minute");
  const sessions = useWorkSessions(startOfWeek(day));
  const work = now && sessions.data ? workDays(sessions.data, now).get(day) : undefined;
  if (!work) return null;
  return (
    <Link
      href={workHref(day)}
      className={cn(
        "flex h-8 w-fit items-center gap-1.5 rounded-full px-3 text-[0.82rem] font-medium",
        work.running
          ? cn(TONE_STYLES.rose.soft, TONE_STYLES.rose.text)
          : cn(TONE_STYLES.yellow.soft, TONE_STYLES.yellow.text),
        className,
      )}
    >
      <Timer className="size-3.5" />
      {work.running ? "Working" : "Worked"} <span className="font-semibold tabular">{formatHours(work.minutes)}</span>
    </Link>
  );
}
