import type { AppLimitRow } from "@/data/core";

/**
 * Time limits for apps on the phone: the apps' time adds up (per day or per visit),
 * and after so many minutes a step comes – a warning, a wait before going on, or the
 * app closes. The Android launcher counts and enforces them; nothing leaves the phone.
 */
export type LimitAction = "warn" | "wait" | "close";
export type LimitStep = { after: number; action: LimitAction; wait?: number };
export type LimitApp = { package: string; label: string };
export type LimitCounting = "day" | "visit";
export type AppLimit = {
  id: string;
  apps: LimitApp[];
  steps: LimitStep[];
  counting: LimitCounting;
  /** The last step again every so many minutes (null: once). */
  repeatEvery: number | null;
  enabled: boolean;
};

/** A visit ends after this long away from its apps (counting "per visit"). */
export const VISIT_GAP_MINUTES = 15;
export const MAX_MINUTES = 1440;
export const MAX_WAIT = 240;
export const MAX_STEPS = 10;

/** A new limit: a warning after 20 minutes, a 5-minute wait after 40, then every 20. */
export const DEFAULT_STEPS: LimitStep[] = [
  { after: 20, action: "warn" },
  { after: 40, action: "wait", wait: 5 },
];
export const DEFAULT_REPEAT = 20;

export const ACTION_LABEL: Record<LimitAction, string> = { warn: "Warning", wait: "Wait", close: "Close it" };

const PACKAGE = /^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)+$/;
const whole = (n: unknown, min: number, max: number) =>
  typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;

/** A row as stored, read defensively (anything odd is left out). */
export function readLimit(row: AppLimitRow): AppLimit {
  const apps = (Array.isArray(row.apps) ? row.apps : []).flatMap((a): LimitApp[] => {
    const app = a as { package?: unknown; label?: unknown } | null;
    return typeof app?.package === "string" && PACKAGE.test(app.package)
      ? [{ package: app.package, label: typeof app.label === "string" ? app.label : "" }]
      : [];
  });
  const steps = (Array.isArray(row.steps) ? row.steps : []).flatMap((s): LimitStep[] => {
    const step = s as { after?: unknown; action?: unknown; wait?: unknown } | null;
    if (!whole(step?.after, 1, MAX_MINUTES)) return [];
    const after = step!.after as number;
    if (step!.action === "wait")
      return whole(step!.wait, 1, MAX_WAIT) ? [{ after, action: "wait", wait: step!.wait as number }] : [];
    return step!.action === "warn" || step!.action === "close" ? [{ after, action: step!.action }] : [];
  });
  return {
    id: row.id,
    apps,
    steps: sortSteps(steps),
    counting: row.counting === "visit" ? "visit" : "day",
    repeatEvery: row.repeat_every,
    enabled: row.enabled,
  };
}

/** In time order; two steps at the same minute: the later one wins. */
export function sortSteps(steps: LimitStep[]): LimitStep[] {
  const byMinute = new Map<number, LimitStep>();
  for (const step of steps) byMinute.set(step.after, step);
  return [...byMinute.values()].sort((a, b) => a.after - b.after);
}

/** Why a limit can't be saved (null: it can). */
export function limitProblem(limit: Pick<AppLimit, "apps" | "steps">): string | null {
  if (limit.apps.length === 0) return "Pick an app first";
  if (limit.steps.length === 0) return "Add a step first";
  return null;
}

/** "Reddit", "Reddit and YouTube", "Reddit, YouTube and 2 more". */
export function appsLabel(apps: LimitApp[]): string {
  const names = apps.map((a) => a.label || a.package);
  if (names.length <= 2) return names.join(" and ");
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}

function stepLabel(step: LimitStep): string {
  if (step.action === "wait") return `${step.after} min: wait ${step.wait} min`;
  return `${step.after} min: ${step.action === "warn" ? "warning" : "close"}`;
}

/** "20 min: warning · 40 min: wait 5 min · then every 20 min" */
export function limitSummary(limit: Pick<AppLimit, "steps" | "repeatEvery" | "counting">): string {
  const parts = limit.steps.map(stepLabel);
  const last = limit.steps.at(-1);
  if (last && limit.repeatEvery && last.action !== "close") parts.push(`then every ${limit.repeatEvery} min`);
  return parts.join(" · ") + (limit.counting === "visit" ? " (per visit)" : "");
}

/** What the phone gets: the limits that are on, with their steps in order. */
export function limitsForPhone(limits: AppLimit[]) {
  return limits
    .filter((l) => l.enabled && l.apps.length > 0 && l.steps.length > 0)
    .map((l) => ({
      id: l.id,
      packages: l.apps.map((a) => a.package),
      labels: l.apps.map((a) => a.label),
      steps: l.steps,
      counting: l.counting,
      repeatEvery: l.steps.at(-1)?.action === "close" ? null : l.repeatEvery,
    }));
}

export type PhoneLimit = ReturnType<typeof limitsForPhone>[number];
