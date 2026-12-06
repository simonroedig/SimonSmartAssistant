/** The phone's battery, from the launcher app. */
export type Battery = { level: number; charging: boolean };

export type BatteryAlert = "low" | "lower" | "critical";

/** Choices for when the low-battery bar shows (0 = never). */
export const BATTERY_WARNING_OPTIONS = [0, 10, 15, 20, 25] as const;

/**
 * How urgent the battery is, or null when it's fine (or charging): at the chosen level
 * it's "low" (amber), from 8 % (or half the level) "lower" (orange), from 5 % "critical"
 * (rose) – a phone that runs flat may take a while to charge again.
 */
export function batteryAlert(battery: Battery | null, warnAt: number): BatteryAlert | null {
  if (!battery || battery.charging || warnAt <= 0 || battery.level > warnAt) return null;
  if (battery.level <= 5) return "critical";
  if (battery.level <= Math.max(warnAt / 2, 8)) return "lower";
  return "low";
}
