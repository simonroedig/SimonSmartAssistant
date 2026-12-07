"use client";

import { Pill } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { AppLink } from "@/components/shell/app-link";
import { CheckCircle } from "@/components/ui/check-circle";
import { useSupplements } from "@/data/supplements";
import { useNow } from "@/hooks/use-now";
import {
  type DueDose,
  dosesFor,
  dueSlots,
  type Season,
  SEASON_EMOJI,
  seasonOf,
  SLOT_EMOJI,
  type SupplementSlot,
} from "@/lib/supplements";
import { cn } from "@/lib/utils";
import { MIND_TONE } from "./mind-parts";

export const SUPPLEMENTS_HREF = "/mind?tab=supplements";

/** The box a morning's or evening's supplements sit in – on Home and in Mind alike. */
export const SLOT_BOX =
  "relative flex items-stretch gap-1.5 overflow-hidden rounded-2xl border border-line bg-surface-strong p-1.5 shadow-(--shadow-card)";

/** "🌙 Evening · ❄️ Winter" (the season left out where it's said already), "· taken" once done. */
export function SlotHead({ slot, season, done }: { slot: SupplementSlot; season?: Season; done?: boolean }) {
  return (
    <span className="flex items-center gap-2 text-sm">
      <Pill className={cn("size-4 shrink-0", MIND_TONE.text)} />
      <span className="truncate">
        <span className="font-semibold">
          {SLOT_EMOJI[slot]} {slot === "morning" ? "Morning" : "Evening"}
        </span>
        {season && (
          <span className="text-faint">
            {" "}
            · {SEASON_EMOJI[season]} {season === "winter" ? "Winter" : "Summer"}
          </span>
        )}
        {done && <span className={cn("font-semibold", MIND_TONE.text)}> · taken</span>}
      </span>
    </span>
  );
}

/** One supplement per line, how many in the section's colour. */
export function DoseList({ doses, done = false }: { doses: DueDose[]; done?: boolean }) {
  if (doses.length === 0) return <p className="text-[0.95rem] text-faint">Nothing</p>;
  return (
    <ul className={cn("text-[0.95rem] leading-snug", done && "text-faint line-through")}>
      {doses.map((dose) => (
        <li key={dose.item.id} className="truncate">
          <span className={cn("font-semibold tabular", !done && MIND_TONE.text)}>{dose.count}×</span> {dose.item.name}
        </li>
      ))}
    </ul>
  );
}

/** The big "Taken": ticks off (and, where it stays, back on). */
export function TakenButton({
  done,
  onClick,
  disabled,
  ...props
}: {
  done: boolean;
  onClick: () => void;
  disabled?: boolean;
  "aria-label"?: string;
  "aria-pressed"?: boolean;
}) {
  return (
    <motion.button
      type="button"
      {...props}
      disabled={disabled}
      onClick={onClick}
      whileTap={{ scale: 0.92 }}
      transition={{ type: "spring", stiffness: 600, damping: 18 }}
      className={cn(
        "ui-action flex w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-xl text-xs font-semibold disabled:opacity-45",
        // Done: solid, with a white tick – unmistakably different from "still to take".
        done ? MIND_TONE.solid : cn(MIND_TONE.soft, MIND_TONE.text),
      )}
    >
      <CheckCircle
        checked={done}
        tone="teal"
        strong
        className={cn("size-8 [&_svg]:size-5", done && "border-transparent bg-transparent text-current")}
      />
      {done ? "Done" : "Taken"}
    </motion.button>
  );
}

/**
 * On Home, under the search: the supplements due now (the morning's from its time, then
 * the evening's), one per line with how many – ticked off with the big button, with an Undo.
 */
export function SupplementBar({ className }: { className?: string }) {
  const { prefs, isLoading, take } = useSupplements();
  const now = useNow("minute");
  // Ticked for a moment before it goes.
  const [done, setDone] = useState(false);
  if (isLoading || !now || !prefs.plan) return null;
  const { day, slots } = dueSlots(prefs, now);
  const slot = slots[0];
  if (!slot) return null;
  const doses = dosesFor(prefs.plan, day, slot, prefs.away);
  return (
    <div data-supplements={slot} className={cn(SLOT_BOX, className)}>
      <AppLink
        href={SUPPLEMENTS_HREF}
        aria-label="Supplements"
        className="flex min-w-0 flex-1 flex-col justify-center gap-1 rounded-xl px-2.5 py-1.5"
      >
        <SlotHead slot={slot} season={seasonOf(prefs.plan, day)} />
        <DoseList doses={doses} />
      </AppLink>
      <TakenButton
        aria-label="Taken"
        done={done}
        disabled={done}
        onClick={() => {
          setDone(true);
          window.setTimeout(() => {
            take(day, slot);
            setDone(false);
          }, 450);
        }}
      />
    </div>
  );
}
