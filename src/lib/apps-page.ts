/**
 * What the launcher's Apps page keeps by the thumb, above the recent apps: the main AI as a
 * big tile and the apps for work. Kept in the account (follows to a new phone) as package
 * names – only installed ones show.
 */

export type WorkLayout = "rows" | "row";

export type AppsPagePrefs = {
  showAi: boolean;
  /** The main AI's package; null: the first installed of `AI_SUGGESTED`. */
  ai: string | null;
  showWork: boolean;
  /** Packages in their order; null: the installed ones of `WORK_SUGGESTED`. */
  work: string[] | null;
  /** Up to five in a row and more in two rows – or always one row to scroll through. */
  workLayout: WorkLayout;
};

export const DEFAULT_APPS_PAGE: AppsPagePrefs = {
  showAi: true,
  ai: null,
  showWork: true,
  work: null,
  workLayout: "rows",
};

/** Ready to use without choosing: the common AI apps, the first one installed. */
export const AI_SUGGESTED = ["com.anthropic.claude", "com.openai.chatgpt", "com.google.android.apps.bard"];

/** …and common apps for work (mail, calendar, notes, tasks, chat). */
export const WORK_SUGGESTED = [
  "com.google.android.gm",
  "com.google.android.calendar",
  "com.google.android.keep",
  "com.google.android.apps.tasks",
  "com.Slack",
];

/** At most this many work apps. */
export const MAX_WORK = 20;

export function parseAppsPage(value: unknown): AppsPagePrefs {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const packages = (list: unknown) =>
    Array.isArray(list) ? [...new Set(list.filter((p): p is string => typeof p === "string" && p.length > 0))] : null;
  return {
    showAi: typeof v.showAi === "boolean" ? v.showAi : DEFAULT_APPS_PAGE.showAi,
    ai: typeof v.ai === "string" && v.ai ? v.ai : null,
    showWork: typeof v.showWork === "boolean" ? v.showWork : DEFAULT_APPS_PAGE.showWork,
    work: packages(v.work)?.slice(0, MAX_WORK) ?? null,
    workLayout: v.workLayout === "row" ? "row" : "rows",
  };
}

/** The main AI's package among the installed ones (null: none). */
export function aiPackage(prefs: AppsPagePrefs, installed: Set<string>): string | null {
  if (prefs.ai) return installed.has(prefs.ai) ? prefs.ai : null;
  return AI_SUGGESTED.find((p) => installed.has(p)) ?? null;
}

/** The work apps' packages among the installed ones, in their order. */
export function workPackages(prefs: AppsPagePrefs, installed: Set<string>): string[] {
  return (prefs.work ?? WORK_SUGGESTED).filter((p) => installed.has(p));
}

/** At most this many side by side next to the AI's tile – more would squeeze them. */
export const WORK_COLUMNS = 4;

/**
 * How the work apps lie: up to four in one row; more in two rows (all in view up to eight –
 * beyond that the two rows scroll sideways). "row": one row that scrolls past four.
 */
export function workGrid(count: number, layout: WorkLayout): { rows: 1 | 2; columns: number; scrolls: boolean } {
  if (layout === "row" || count <= WORK_COLUMNS)
    return { rows: 1, columns: Math.max(count, WORK_COLUMNS), scrolls: count > WORK_COLUMNS };
  const columns = Math.ceil(count / 2);
  return { rows: 2, columns, scrolls: columns > WORK_COLUMNS };
}
