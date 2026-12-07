"use client";

import { ChevronDown, ClipboardCopy, Pill } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { useSupplements } from "@/data/supplements";
import { useNow } from "@/hooks/use-now";
import { formatWeekdayShort, fromDayKey } from "@/lib/date";
import {
  type Dose,
  dosesFor,
  isOtherDay,
  readPlan,
  type Season,
  SEASON_EMOJI,
  SLOT_EMOJI,
  seasonOf,
  SUPPLEMENT_FORMAT,
  type Supplement,
  type SupplementPlan,
  type SupplementSlot,
  supplementDay,
} from "@/lib/supplements";
import { cn } from "@/lib/utils";
import { MIND_TONE } from "./mind-parts";
import { DoseList, SLOT_BOX, SlotHead, TakenButton } from "./supplement-bar";

const SLOTS: SupplementSlot[] = ["morning", "evening"];
const SLOT_NAME: Record<SupplementSlot, string> = { morning: "Morning", evening: "Evening" };
const SEASON_NAME: Record<Season, string> = { winter: "Winter", summer: "Summer" };
const MORNING_OPTIONS = [3, 4, 5, 6].map((h) => ({ value: h * 60, label: `${h}:00` }));
const EVENING_OPTIONS = [16, 17, 18, 19, 20].map((h) => ({ value: h * 60, label: `${h}:00` }));

const SMALL_HEAD = "text-xs font-semibold tracking-wide text-faint uppercase";

/**
 * Mind → Supplements: what's taken today (ticked off here or on Home), the plan for winter
 * and summer, every supplement with its label – and which of them are at home just now.
 */
export function SupplementsView() {
  const { prefs, isLoading, save, setTaken } = useSupplements();
  const now = useNow("minute");
  if (isLoading || !now) return <div className="skeleton h-48 rounded-(--radius-card)" />;
  const plan = prefs.plan;
  const editor = (
    <PlanEditor
      plan={plan}
      onPlan={(next) =>
        // "Not at home" stays for the supplements still in it.
        save({ plan: next, away: prefs.away.filter((id) => next.items.some((i) => i.id === id)) })
      }
      onRemove={() => {
        const before = prefs;
        save({ plan: null, away: [], taken: {} });
        toast("Plan removed", { action: { label: "Undo", onClick: () => save(before) } });
      }}
    />
  );
  if (!plan) return editor;

  const day = supplementDay(now, prefs.morningFrom);
  const season = seasonOf(plan, day);
  const other = isOtherDay(day);
  const taken = prefs.taken[day] ?? [];
  const daily = plan.items.filter((i) => !i.asNeeded);
  const asNeeded = plan.items.filter((i) => i.asNeeded);

  return (
    <div className="grid gap-3 pb-4">
      <Card className="gap-3 p-4" aria-label="Today">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h2 className="font-semibold">
            {formatWeekdayShort(fromDayKey(day))} · {SEASON_EMOJI[season]} {SEASON_NAME[season]}
          </h2>
          <span className="text-sm text-faint">{other ? "an every-other day" : "not an every-other day"}</span>
        </div>
        {plan.general && <p className="text-sm text-muted">{plan.general}</p>}
        <div className="grid gap-2 md:grid-cols-2">
          {SLOTS.map((slot) => {
            const doses = dosesFor(plan, day, slot, prefs.away, season);
            const done = taken.includes(slot);
            return (
              <div
                key={slot}
                data-slot={slot}
                className={cn(SLOT_BOX, done && cn(MIND_TONE.soft, "border-transparent shadow-none"))}
              >
                <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 px-2.5 py-1.5">
                  <SlotHead slot={slot} done={done} />
                  <DoseList doses={doses} done={done} />
                </div>
                <TakenButton
                  aria-label={`${SLOT_NAME[slot]} taken`}
                  aria-pressed={done}
                  done={done}
                  disabled={doses.length === 0}
                  onClick={() => setTaken(day, slot, !done)}
                />
              </div>
            );
          })}
        </div>
      </Card>

      <Card className="gap-3 p-4" aria-label="Plan">
        <h2 className="font-semibold">{plan.title ?? "Plan"}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {(["winter", "summer"] as const).map((s) => (
            <SeasonPlan key={s} plan={plan} season={s} current={s === season} />
          ))}
        </div>
        {asNeeded.length > 0 && (
          <p className="text-sm">
            <span className="font-semibold">As needed: </span>
            <span className="text-muted">{asNeeded.map((i) => i.name).join(", ")}</span>
          </p>
        )}
      </Card>

      <div className="grid gap-3 md:grid-cols-2">
        {[...daily, ...asNeeded].map((item) => (
          <ItemCard
            key={item.id}
            item={item}
            atHome={!prefs.away.includes(item.id)}
            onAtHome={(home) =>
              save({ away: home ? prefs.away.filter((id) => id !== item.id) : [...prefs.away, item.id] })
            }
          />
        ))}
      </div>

      <Card className="gap-3 p-4" aria-label="Reminder on Home">
        <h2 className="font-semibold">Reminder on Home</h2>
        <p className="-mt-2 text-sm text-muted">{"Shown from then on until ticked off – the evening's takes over."}</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="w-16 text-sm">Morning</span>
          <Segmented
            label="Morning from"
            size="sm"
            value={prefs.morningFrom}
            options={withCurrent(MORNING_OPTIONS, prefs.morningFrom)}
            onChange={(morningFrom) => save({ morningFrom })}
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="w-16 text-sm">Evening</span>
          <Segmented
            label="Evening from"
            size="sm"
            value={prefs.eveningFrom}
            options={withCurrent(EVENING_OPTIONS, prefs.eveningFrom)}
            onChange={(eveningFrom) => save({ eveningFrom })}
          />
        </div>
      </Card>

      {plan.footnotes && <p className="px-1 text-xs whitespace-pre-line text-faint">{plan.footnotes}</p>}
      {editor}
    </div>
  );
}

/** A stored time that isn't among the choices stays choosable. */
function withCurrent(options: { value: number; label: string }[], current: number) {
  if (options.some((o) => o.value === current)) return options;
  const label = `${Math.floor(current / 60)}:${String(current % 60).padStart(2, "0")}`;
  return [...options, { value: current, label }].sort((a, b) => a.value - b.value);
}

/** One season's mornings and evenings (the every-other-day ones marked). */
function SeasonPlan({ plan, season, current }: { plan: SupplementPlan; season: Season; current: boolean }) {
  const of = (slot: SupplementSlot) =>
    plan.doses.filter((d) => d.slot === slot && (!d.seasons || d.seasons.includes(season)));
  const months = plan.winterMonths.length;
  return (
    <div data-season={season} className="rounded-2xl bg-fg/4 p-3">
      <p className="mb-1.5 text-sm font-semibold">
        {SEASON_EMOJI[season]} {SEASON_NAME[season]}
        {current && <span className={cn("ml-1.5 text-xs font-medium", MIND_TONE.text)}>now</span>}
        <span className="ml-1.5 text-xs font-normal text-faint">
          {season === "winter" ? monthRange(plan.winterMonths) : `${12 - months} months`}
        </span>
      </p>
      {SLOTS.map((slot) => (
        <div key={slot} className="mt-1">
          <p className={SMALL_HEAD}>
            {SLOT_EMOJI[slot]} {SLOT_NAME[slot]}
          </p>
          <ul className="text-sm">
            {of(slot).map((dose, i) => (
              <DoseLine key={i} dose={dose} plan={plan} />
            ))}
            {of(slot).length === 0 && <li className="text-faint">Nothing</li>}
          </ul>
        </div>
      ))}
    </div>
  );
}

function DoseLine({ dose, plan }: { dose: Dose; plan: SupplementPlan }) {
  const item = plan.items.find((i) => i.id === dose.item);
  if (!item) return null;
  return (
    <li>
      <span className={cn("font-semibold tabular", MIND_TONE.text)}>{dose.count}×</span> {item.name}
      {dose.everyOtherDay && <span className="text-faint"> · every other day</span>}
    </li>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Oct–Mar" for consecutive months (across the new year), else listed. */
function monthRange(months: number[]): string {
  const set = new Set(months);
  const start = months.find((m) => !set.has(m === 1 ? 12 : m - 1));
  if (start === undefined || months.length === 12) return "all year";
  let end = start;
  while (set.has(end === 12 ? 1 : end + 1) && end !== (start === 1 ? 12 : start - 1)) end = end === 12 ? 1 : end + 1;
  const run = ((end - start + 12) % 12) + 1;
  if (run !== set.size) return months.map((m) => MONTHS[m - 1]).join(", ");
  return `${MONTHS[start - 1]}–${MONTHS[end - 1]}`;
}

/** A supplement: name and "at home" at a glance, the details (label and all) a tap away. */
function ItemCard({
  item,
  atHome,
  onAtHome,
}: {
  item: Supplement;
  atHome: boolean;
  onAtHome: (home: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Card as="article" aria-label={item.name} className={cn("p-1", !atHome && "opacity-70")}>
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-[calc(var(--radius-card)-4px)] px-3 py-2.5 text-left hover:bg-fg/4"
        >
          <Pill className={cn("size-[18px] shrink-0", MIND_TONE.text)} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">
              {item.name}
              {item.asNeeded && <span className="ml-1.5 text-xs font-normal text-faint">as needed</span>}
            </span>
            {item.kind && <span className="block truncate text-sm text-muted">{item.kind}</span>}
          </span>
          <ChevronDown className={cn("size-4 shrink-0 text-faint transition-transform", open && "rotate-180")} />
        </button>
        <Switch checked={atHome} onCheckedChange={onAtHome} label={`${item.name} at home`} className="mr-3 shrink-0" />
      </div>
      {!atHome && (
        <p className="px-4 pb-2 text-xs text-amber-700 dark:text-amber-300">Not at home – left out of the reminders</p>
      )}
      {open && (
        <div className="grid gap-2.5 px-4 pt-1 pb-3 text-sm">
          {item.what && <Detail head="What">{item.what}</Detail>}
          {item.why && <Detail head="Why">{item.why}</Detail>}
          {item.intake && <Detail head="Intake">{item.intake}</Detail>}
          {item.note && <Detail head="Note">{item.note}</Detail>}
          {item.label && (
            <div>
              <p className={SMALL_HEAD}>{item.label.title ?? "Label"}</p>
              <div className="mt-1 overflow-x-auto">
                <table className="w-full text-left text-[0.8rem]">
                  {item.label.head.length > 0 && (
                    <thead>
                      <tr className="text-faint">
                        {item.label.head.map((h, i) => (
                          <th key={i} className="py-1 pr-3 font-medium">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                  )}
                  <tbody>
                    {item.label.rows.map((row, r) => (
                      <tr key={r} className="border-t border-line">
                        {row.map((cell, c) => (
                          <td key={c} className={cn("py-1 pr-3", c > 0 && "whitespace-nowrap tabular")}>
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function Detail({ head, children }: { head: string; children: React.ReactNode }) {
  return (
    <div>
      <p className={SMALL_HEAD}>{head}</p>
      <p className="whitespace-pre-line text-muted">{children}</p>
    </div>
  );
}

/** The plan as it's stored, readable as JSON (with the empty fields left out). */
function planJson(plan: SupplementPlan | null): string {
  return plan ? JSON.stringify(plan, null, 2) : "";
}

/**
 * The plan as JSON – pasted in (made by an AI from the labels and the schedule; the format is
 * one tap away), looked at and changed here at the bottom. It lives in the account, never in
 * the app's code.
 */
function PlanEditor({
  plan,
  onPlan,
  onRemove,
}: {
  plan: SupplementPlan | null;
  onPlan: (plan: SupplementPlan) => void;
  onRemove: () => void;
}) {
  // What's typed, until saved; untouched, it follows the stored plan.
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const stored = planJson(plan);
  const text = draft ?? stored;
  const changed = draft !== null && draft.trim() !== stored.trim();
  const saveDraft = () => {
    const read = readPlan(text);
    if ("problem" in read) setProblem(read.problem);
    else {
      onPlan(read.plan);
      setDraft(null);
      toast(`Plan with ${read.plan.items.length} supplements saved`);
    }
  };
  const copy = (value: string, done: string) =>
    void navigator.clipboard
      .writeText(value)
      .then(() => toast(done))
      .catch(() => toast("Couldn't copy"));
  return (
    <Card className="gap-3 p-4" aria-label="Supplement plan">
      <div className="flex items-center gap-2">
        <Pill className={cn("size-5", MIND_TONE.text)} />
        <h2 className="font-semibold">{plan ? "The plan as JSON" : "Your supplement plan"}</h2>
      </div>
      <p className="text-sm text-muted">
        {plan
          ? "Change it here – or copy it with the format to an AI, say what should change and paste its answer."
          : "Paste your plan as JSON. Easiest: copy the format, give it to an AI with your labels and schedule, and paste its answer here. Then Home reminds you in the morning and the evening."}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => copy(SUPPLEMENT_FORMAT, "Format copied")}>
          <ClipboardCopy />
          Copy format for an AI
        </Button>
        {plan && (
          <Button variant="secondary" size="sm" onClick={() => copy(stored, "Plan copied")}>
            <ClipboardCopy />
            Copy plan
          </Button>
        )}
      </div>
      <Textarea
        value={text}
        onChange={(e) => {
          setDraft(e.target.value);
          setProblem(null);
        }}
        aria-label="Plan (JSON)"
        placeholder='{ "items": [...], "doses": [...] }'
        rows={plan ? 12 : 6}
        spellCheck={false}
        className="font-mono text-xs"
      />
      {problem && <p className="text-sm text-amber-700 dark:text-amber-300">{problem}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {plan && (
          <Button variant="danger" size="sm" onClick={onRemove}>
            Remove plan
          </Button>
        )}
        {changed && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setDraft(null);
              setProblem(null);
            }}
          >
            Discard changes
          </Button>
        )}
        <Button
          size="sm"
          disabled={plan ? !changed : !text.trim()}
          className={cn("ml-auto", MIND_TONE.solid)}
          onClick={saveDraft}
        >
          Save plan
        </Button>
      </div>
    </Card>
  );
}
