"use client";

import { Minus, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { STAMP } from "./clock-bar";
import { CHIP, CHIP_IDLE, CHIP_ON } from "@/components/ui/chip";
import { Input, Label } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { TimeField } from "@/components/ui/time-field";
import { useSaveWorkDay, useSetWeekTarget, type WorkDayInput } from "@/data/work";
import { type DayKey, formatDayMonth, formatWeekday, fromDayKey, isoWeek, toDayKey } from "@/lib/date";
import { MINUTES_PER_DAY } from "@/lib/time";
import { TONE_STYLES } from "@/lib/tones";
import { cn } from "@/lib/utils";
import {
  formatHours,
  parseHours,
  rowsProblem,
  rowsToSessions,
  sessionsToRows,
  type WorkDay,
  type WorkRow,
  workDays,
} from "@/lib/work-time";

const PROBLEMS = {
  order: "A stretch ends before it starts, or before the one above ends.",
  running: "Only the last stretch can still be running.",
  long: "A stretch can't be longer than a day.",
} as const;

const BREAKS = [0, 15, 30, 45, 60];

/** Minutes since the day's midnight, now (for "End now"). */
function minutesSince(day: DayKey, now: Date): number {
  const midnight = fromDayKey(day);
  const days = Math.round((fromDayKey(toDayKey(now)).getTime() - midnight.getTime()) / 86_400_000);
  return days * MINUTES_PER_DAY + now.getHours() * 60 + now.getMinutes();
}

/**
 * One day's work: its stretches (from – to), and a break forgotten to clock. Saves on
 * close, like every sheet; times that don't fit together keep the day as it was – and
 * say so.
 */
export function WorkDaySheet({
  day,
  work,
  onClose,
}: {
  day: DayKey | null;
  work: WorkDay | null;
  onClose: () => void;
}) {
  return day ? <DayForm key={day} day={day} work={work} onClose={onClose} /> : null;
}

function DayForm({ day, work, onClose }: { day: DayKey; work: WorkDay | null; onClose: () => void }) {
  const original = work ? sessionsToRows(day, work.sessions) : [];
  const originalBreak = work?.sessions.reduce((sum, s) => sum + s.break_minutes, 0) ?? 0;
  const [rows, setRows] = useState<WorkRow[]>(original);
  const [breakMinutes, setBreakMinutes] = useState(originalBreak);
  const [open, setOpen] = useState(true);
  const save = useSaveWorkDay();
  const problem = rowsProblem(rows);
  const date = fromDayKey(day);

  const preview = problem
    ? null
    : workDays(
        (rowsToSessions(day, rows, breakMinutes) ?? []).map((s, i) => ({ id: s.id ?? String(i), ...s })),
        new Date(),
      ).get(day);

  const write = (next: WorkRow[], minutes: number) => {
    const sessions = rowsToSessions(day, next, minutes);
    if (!sessions) return false;
    const kept = new Set(next.map((r) => r.id).filter(Boolean));
    save.mutate({ remove: (work?.sessions ?? []).map((s) => s.id).filter((id) => !kept.has(id)), rows: sessions });
    return true;
  };

  const close = () => {
    if (!open) return;
    setOpen(false);
    const changed = JSON.stringify(rows) !== JSON.stringify(original) || breakMinutes !== originalBreak;
    if (changed && !write(rows, breakMinutes)) {
      toast.warning("The times don't fit – the day stays as it was.", {
        description: problem ? PROBLEMS[problem] : undefined,
      });
    }
    window.setTimeout(onClose, 250);
  };

  const removeDay = () => {
    setOpen(false);
    const before = work?.sessions ?? [];
    save.mutate({ remove: before.map((s) => s.id), rows: [] });
    toast(`${formatWeekday(date)}: times removed`, {
      action: {
        label: "Undo",
        onClick: () =>
          save.mutate({
            remove: [],
            rows: before.map((s): WorkDayInput => ({
              id: s.id,
              started_at: s.started_at,
              ended_at: s.ended_at,
              break_minutes: s.break_minutes,
            })),
          }),
      },
    });
    window.setTimeout(onClose, 250);
  };

  const setRow = (index: number, patch: Partial<WorkRow>) =>
    setRows((list) => list.map((r, i) => (i === index ? { ...r, ...patch } : r)));

  const addRow = () =>
    setRows((list) => {
      const last = list[list.length - 1];
      // A day typed in afterwards: a usual one, 08:00 – 17:00. Another stretch: half an hour after the last.
      if (!last) return [{ start: 8 * 60, end: 17 * 60 }];
      const start = Math.min((last.end ?? last.start + 60) + 30, MINUTES_PER_DAY - 60);
      return [...list, { start, end: start + 60 }];
    });

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && close()}
      title={`${formatWeekday(date)}, ${formatDayMonth(date)}`}
      description={`Week ${isoWeek(day)}`}
      size="sm"
      footer={
        <>
          {original.length > 0 && (
            <Button variant="danger" size="icon" aria-label="Remove this day's times" onClick={removeDay}>
              <Trash2 />
            </Button>
          )}
          <Button variant="ghost" className="ml-auto" onClick={close}>
            Done
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p
          className={cn(
            "rounded-2xl px-4 py-3 text-sm",
            problem ? "bg-amber-500/14 text-amber-700 dark:text-amber-300" : "well",
          )}
        >
          {problem ? (
            PROBLEMS[problem]
          ) : (
            <>
              Worked <span className="font-semibold tabular">{formatHours(preview?.minutes ?? 0)}</span>
              {(preview?.breakMinutes ?? 0) > 0 && (
                <span className="text-muted"> · breaks {formatHours(preview!.breakMinutes)}</span>
              )}
            </>
          )}
        </p>

        {rows.map((row, i) => (
          <div key={row.id ?? `new-${i}`} className="flex flex-col gap-2 rounded-2xl p-3 well">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wide text-faint uppercase">
                {rows.length > 1 ? `Stretch ${i + 1}` : "Stretch"}
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove stretch ${i + 1}`}
                onClick={() => setRows((list) => list.filter((_, j) => j !== i))}
              >
                <X />
              </Button>
            </div>
            <div className="grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-2">
              <span className="text-sm text-muted">From</span>
              <TimeField
                label="From"
                value={row.start}
                step={5}
                max={MINUTES_PER_DAY - 5}
                onChange={(start) => setRow(i, { start })}
              />
              <span className="text-sm text-muted">To</span>
              {row.end === null ? (
                <div className="flex min-h-11 items-center gap-2">
                  <span className="flex-1 text-sm text-muted">Still clocked in</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className={STAMP.out}
                    onClick={() => setRow(i, { end: Math.max(row.start + 5, minutesSince(day, new Date())) })}
                  >
                    End now
                  </Button>
                </div>
              ) : (
                <TimeField
                  label="To"
                  value={row.end}
                  step={5}
                  min={row.start + 5}
                  max={row.start + MINUTES_PER_DAY}
                  onChange={(end) => setRow(i, { end })}
                />
              )}
            </div>
          </div>
        ))}

        <Button variant="secondary" onClick={addRow}>
          <Plus /> {rows.length ? "Add a stretch" : "Add the day's time"}
        </Button>

        <div>
          <Label>Break you didn&apos;t clock</Label>
          <div className="flex flex-wrap items-center gap-1.5">
            {BREAKS.map((minutes) => (
              <button
                key={minutes}
                type="button"
                aria-pressed={breakMinutes === minutes}
                onClick={() => setBreakMinutes(minutes)}
                className={cn(CHIP, breakMinutes === minutes ? cn(CHIP_ON, TONE_STYLES.emerald.soft) : CHIP_IDLE)}
              >
                {minutes === 0 ? "None" : `${minutes} min`}
              </button>
            ))}
            <span className="ml-auto flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="5 minutes less break"
                disabled={breakMinutes <= 0}
                onClick={() => setBreakMinutes((m) => Math.max(0, m - 5))}
              >
                <Minus />
              </Button>
              <span className="w-14 text-center text-sm font-semibold tabular">{breakMinutes} min</span>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="5 minutes more break"
                onClick={() => setBreakMinutes((m) => Math.min(720, m + 5))}
              >
                <Plus />
              </Button>
            </span>
          </div>
        </div>
      </div>
    </Sheet>
  );
}

const TARGETS = [40, 32, 24, 16, 8];

/** What a week should have had – holidays and days off already taken out. Saves on close. */
export function WeekTargetSheet({
  week,
  target,
  onClose,
}: {
  week: DayKey | null;
  target: number | null;
  onClose: () => void;
}) {
  return week ? <TargetForm key={week} week={week} target={target} onClose={onClose} /> : null;
}

function TargetForm({ week, target, onClose }: { week: DayKey; target: number | null; onClose: () => void }) {
  const [text, setText] = useState(target === null ? "" : formatHours(target).replace(" h", "").replace(/:00$/, ""));
  const [open, setOpen] = useState(true);
  const set = useSetWeekTarget();
  const minutes = parseHours(text);
  const invalid = text.trim() !== "" && (minutes === null || minutes > 168 * 60);

  const close = () => {
    if (!open) return;
    setOpen(false);
    if (invalid) {
      toast.warning(`"${text}" isn't a number of hours – the week stays as it was.`);
    } else {
      const next = text.trim() ? minutes : null;
      if (next !== target) set.mutate({ week, minutes: next });
    }
    window.setTimeout(onClose, 250);
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && close()}
      title={`Week ${isoWeek(week)}: hours it should have`}
      description="Holidays and days off already taken out – your over- or undertime is measured against it."
      size="sm"
      footer={
        <Button variant="ghost" className="ml-auto" onClick={close}>
          Done
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-1.5">
          {TARGETS.map((hours) => (
            <button
              key={hours}
              type="button"
              aria-pressed={minutes === hours * 60}
              onClick={() => setText(String(hours))}
              className={cn(CHIP, minutes === hours * 60 ? cn(CHIP_ON, TONE_STYLES.emerald.soft) : CHIP_IDLE)}
            >
              {hours} h
            </button>
          ))}
        </div>
        <div>
          <Label htmlFor="work-target">Hours</Label>
          <Input
            id="work-target"
            inputMode="decimal"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="e.g. 32 or 37:30 – empty: none"
            className={cn(invalid && "border-amber-500/60")}
          />
          {invalid && (
            <p className="mt-1.5 px-1 text-xs text-amber-700 dark:text-amber-300">Hours like 32, 32.5 or 37:30.</p>
          )}
        </div>
      </div>
    </Sheet>
  );
}
