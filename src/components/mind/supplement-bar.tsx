"use client";

import { Pill } from "lucide-react";
import { motion } from "motion/react";
import { AppLink } from "@/components/shell/app-link";
import { CheckCircle } from "@/components/ui/check-circle";
import { useSupplements } from "@/data/supplements";
import { useNow } from "@/hooks/use-now";
import { doseLabel, dosesFor, dueSlots, seasonOf } from "@/lib/supplements";
import { cn } from "@/lib/utils";
import { MIND_TONE } from "./mind-parts";

export const SUPPLEMENTS_HREF = "/mind?tab=supplements";

/**
 * On Home, as tall as the search: the supplements due now (the morning's from its time,
 * then the evening's) – ticked off right here, with an Undo.
 */
export function SupplementBar({ className }: { className?: string }) {
  const { prefs, isLoading, take } = useSupplements();
  const now = useNow("minute");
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
        "relative flex h-12 items-center overflow-hidden rounded-2xl border border-line bg-surface-strong shadow-(--shadow-card)",
        className,
      )}
    >
      <AppLink
        href={SUPPLEMENTS_HREF}
        aria-label="Supplements"
        className="flex h-full min-w-0 flex-1 items-center gap-2.5 pr-2 pl-4 text-[0.95rem]"
      >
        <Pill className={cn("size-[18px] shrink-0", MIND_TONE.text)} />
        {/* Two lines: what to take reads in full on a phone too. */}
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-xs text-faint">
            {slot === "morning" ? "Morning" : "Evening"} · {season === "winter" ? "Winter" : "Summer"}
          </span>
          <span className="block truncate font-semibold">{doses.map(doseLabel).join(" · ")}</span>
        </span>
      </AppLink>
      <motion.button
        type="button"
        aria-label="Taken"
        onClick={() => take(day, slot)}
        whileTap={{ scale: 0.9 }}
        transition={{ type: "spring", stiffness: 600, damping: 18 }}
        className="ui-action relative mr-1 grid size-10 shrink-0 place-items-center rounded-xl hover:bg-fg/5"
      >
        <CheckCircle checked={false} tone="teal" strong />
      </motion.button>
    </div>
  );
}
