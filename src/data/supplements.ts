"use client";

import { toast } from "sonner";
import type { DayKey } from "@/lib/date";
import { type SupplementPrefs, type SupplementSlot, withTaken } from "@/lib/supplements";
import { TOAST_TONE } from "@/lib/tones";
import { useSettings, useSettingsRow, useUpdateSettings } from "./settings";

const SLOT_NAME: Record<SupplementSlot, string> = { morning: "Morning", evening: "Evening" };

/** The supplement plan (in the account's settings) and its changes: ticked off, at home, times, a new plan. */
export function useSupplements() {
  const { settings, isLoading } = useSettings();
  const row = useSettingsRow();
  const update = useUpdateSettings();
  const prefs = settings.supplements;

  const save = (patch: Partial<SupplementPrefs>) => {
    // Read again at the time of the change: two quick taps both count.
    const current = row.data;
    if (current) update.mutate({ current, supplements: { ...prefs, ...patch } });
  };

  const setTaken = (day: DayKey, slot: SupplementSlot, done: boolean) =>
    save({ taken: withTaken(prefs.taken, day, slot, done) });

  return {
    prefs,
    isLoading,
    save,
    setTaken,
    /** Ticked off with an Undo. */
    take(day: DayKey, slot: SupplementSlot) {
      setTaken(day, slot, true);
      toast(`${SLOT_NAME[slot]}'s supplements taken`, {
        action: { label: "Undo", onClick: () => setTaken(day, slot, false) },
        classNames: { toast: TOAST_TONE.teal },
      });
    },
  };
}
