"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Sheet } from "@/components/ui/sheet";
import { TimeField } from "@/components/ui/time-field";
import { useWorkSessions } from "@/data/work";
import { useNow } from "@/hooks/use-now";
import { useToday } from "@/hooks/use-today";
import { type DayKey, formatTime, formatWeekdayShort, fromDayKey, startOfWeek } from "@/lib/date";
import { clamp, minutesOfDay } from "@/lib/time";
import { cn } from "@/lib/utils";
import { formatHours, openSession, sessionDay, workDays } from "@/lib/work-time";
import { STAMP, useStamp } from "./clock-bar";

/** Today at that many minutes after midnight. */
function todayAt(day: DayKey, minutes: number): Date {
  const d = fromDayKey(day);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, minutes);
}

/**
 * Clocking in and out on the Work time page – now, or "Earlier…" for the start (or end)
 * that was forgotten: at 10 you can still clock in from 8, and it keeps running.
 */
export function ClockCard({ onOpenDay }: { onOpenDay: (day: DayKey) => void }) {
  const today = useToday();
  const now = useNow("minute");
  const sessions = useWorkSessions(today ? startOfWeek(today) : null);
  const stamp = useStamp();
  const [earlier, setEarlier] = useState(false);
  if (!today || !now || !sessions.data) return <div className="skeleton h-[4.5rem] rounded-(--radius-card)" />;

  const running = openSession(sessions.data);
  const todayWork = workDays(sessions.data, now).get(today);
  const nowMinutes = minutesOfDay(now);
  const since = running ? new Date(running.started_at) : null;
  // Running since an earlier day: its end belongs to that day – set it there.
  const fromEarlierDay = running !== null && sessionDay(running) !== today;
  // Clocking in again today: not before the last stretch ended.
  const lastEnd = todayWork?.sessions
    .filter((s) => s.ended_at)
    .reduce((latest, s) => Math.max(latest, minutesOfDay(new Date(s.ended_at!))), 0);
  const min = running ? (since ? minutesOfDay(since) + 5 : 0) : (lastEnd ?? 0);
  const canGoBack = !fromEarlierDay && nowMinutes - min >= 5;

  return (
    <Card className="flex-row flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <p className="min-w-0 flex-1 text-sm">
        {fromEarlierDay && since ? (
          <span className="text-amber-700 dark:text-amber-300">
            Still clocked in since {formatWeekdayShort(since)} {formatTime(since)}
          </span>
        ) : running && since ? (
          <>
            <span className="font-semibold tabular">{formatHours(todayWork?.minutes ?? 0)}</span>
            <span className="text-muted"> today · since {formatTime(since)}</span>
          </>
        ) : todayWork ? (
          <>
            <span className="font-semibold tabular">{formatHours(todayWork.minutes)}</span>
            <span className="text-muted"> today</span>
          </>
        ) : (
          <span className="text-muted">Not clocked in yet</span>
        )}
      </p>
      <div className="flex items-center gap-1.5">
        {fromEarlierDay && running ? (
          <Button
            size="sm"
            variant="ghost"
            className="bg-amber-500/16 text-amber-700 dark:text-amber-300"
            onClick={() => onOpenDay(sessionDay(running))}
          >
            Set end
          </Button>
        ) : (
          <>
            {canGoBack && (
              <Button size="sm" variant="ghost" onClick={() => setEarlier(true)}>
                Earlier…
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              className={cn("min-w-[6.5rem] font-semibold", running ? STAMP.out : STAMP.in)}
              onClick={() => (running ? stamp.out(running.id, new Date(), undefined) : stamp.in(new Date()))}
            >
              {running ? "Clock out" : "Clock in"}
            </Button>
          </>
        )}
      </div>
      {earlier && (
        <EarlierSheet
          mode={running ? "out" : "in"}
          min={min}
          max={nowMinutes}
          onClose={() => setEarlier(false)}
          onStamp={(minutes) => {
            const at = todayAt(today, minutes);
            if (running) stamp.out(running.id, at);
            else stamp.in(at);
          }}
        />
      )}
    </Card>
  );
}

/** The time it really started (or ended) – today, not later than now. */
function EarlierSheet({
  mode,
  min,
  max,
  onClose,
  onStamp,
}: {
  mode: "in" | "out";
  min: number;
  max: number;
  onClose: () => void;
  onStamp: (minutes: number) => void;
}) {
  const [open, setOpen] = useState(true);
  // A round time a little before now, to start from.
  const [value, setValue] = useState(clamp(Math.floor((max - 30) / 5) * 5, min, max));
  const close = () => {
    setOpen(false);
    window.setTimeout(onClose, 250);
  };
  const verb = mode === "in" ? "Clock in" : "Clock out";
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && close()}
      title={mode === "in" ? "When did you start?" : "When did you stop?"}
      description={mode === "in" ? "Clocked in from then on – it keeps running." : "The stretch ends then, not now."}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button
            variant="ghost"
            className={cn("ml-auto font-semibold", mode === "in" ? STAMP.in : STAMP.out)}
            onClick={() => {
              onStamp(value);
              close();
            }}
          >
            {verb} at {formatTime(new Date(2000, 0, 1, 0, value))}
          </Button>
        </>
      }
    >
      <TimeField
        label={mode === "in" ? "Started" : "Stopped"}
        value={value}
        step={5}
        min={min}
        max={max}
        onChange={setValue}
      />
    </Sheet>
  );
}
