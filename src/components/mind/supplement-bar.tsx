"use client";

import { Pill } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { AppLink } from "@/components/shell/app-link";
import { CheckCircle } from "@/components/ui/check-circle";
import { useSupplements } from "@/data/supplements";
import { useNow } from "@/hooks/use-now";
import { dosesFor, dueSlots, SEASON_EMOJI, seasonOf, SLOT_EMOJI } from "@/lib/supplements";
import { cn } from "@/lib/utils";
import { MIND_TONE } from "./mind-parts";

export const SUPPLEMENTS_HREF = "/mind?tab=supplements";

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
  const season = seasonOf(prefs.plan, day);
  return (
    <div
      data-supplements={slot}
      className={cn(
        "relative flex items-stretch gap-1.5 overflow-hidden rounded-2xl border border-line bg-surface-strong p-1.5 shadow-(--shadow-card)",
        className,
      )}
    >
      <AppLink
        href={SUPPLEMENTS_HREF}
        aria-label="Supplements"
        className="flex min-w-0 flex-1 flex-col justify-center gap-1 rounded-xl px-2.5 py-1.5"
      >
        <span className="flex items-center gap-2 text-sm">
          <Pill className={cn("size-4 shrink-0", MIND_TONE.text)} />
          <span className="truncate">
            <span className="font-semibold">
              {SLOT_EMOJI[slot]} {slot === "morning" ? "Morning" : "Evening"}
            </span>
            <span className="text-faint">
              {" "}
              · {SEASON_EMOJI[season]} {season === "winter" ? "Winter" : "Summer"}
            </span>
          </span>
        </span>
        <ul className="text-[0.95rem] leading-snug">
          {doses.map((dose) => (
            <li key={dose.item.id} className="truncate">
              <span className={cn("font-semibold tabular", MIND_TONE.text)}>{dose.count}×</span> {dose.item.name}
            </li>
          ))}
        </ul>
      </AppLink>
      <motion.button
        type="button"
        aria-label="Taken"
        disabled={done}
        onClick={() => {
          setDone(true);
          window.setTimeout(() => {
            take(day, slot);
            setDone(false);
          }, 450);
        }}
        whileTap={{ scale: 0.92 }}
        transition={{ type: "spring", stiffness: 600, damping: 18 }}
        className={cn(
          "ui-action flex w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-xl text-xs font-semibold",
          MIND_TONE.soft,
          MIND_TONE.text,
        )}
      >
        <CheckCircle checked={done} tone="teal" strong className="size-8 [&_svg]:size-5" />
        Taken
      </motion.button>
    </div>
  );
}
