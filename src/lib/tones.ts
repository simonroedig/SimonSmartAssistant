/**
 * One colour per section, used for the navigation, card headers and accents.
 * Home and the generic UI use the violet accent.
 */
export type Tone =
  | "accent"
  | "rose"
  | "emerald"
  | "amber"
  | "yellow"
  | "orange"
  | "sky"
  | "fuchsia"
  | "teal"
  | "slate";

export const TONE_STYLES: Record<
  Tone,
  {
    /** Icon colour. */
    text: string;
    /** Icon badge / active pill background. */
    soft: string;
    /** Solid fill (buttons, selected day). */
    solid: string;
  }
> = {
  accent: { text: "text-accent", soft: "bg-accent-soft", solid: "bg-accent text-accent-fg" },
  rose: {
    text: "text-rose-500 dark:text-rose-300",
    soft: "bg-rose-500/12 dark:bg-rose-400/14",
    // The icon's own shades: deep in light, soft in dark.
    solid: "bg-rose-500 text-white dark:bg-rose-300 dark:text-rose-950",
  },
  emerald: {
    text: "text-emerald-600 dark:text-emerald-300",
    soft: "bg-emerald-500/14",
    solid: "bg-emerald-500 text-white dark:text-emerald-950",
  },
  amber: {
    text: "text-amber-600 dark:text-amber-300",
    soft: "bg-amber-500/16",
    solid: "bg-amber-500 text-white dark:text-amber-950",
  },
  yellow: {
    text: "text-yellow-600 dark:text-yellow-300",
    soft: "bg-yellow-400/22 dark:bg-yellow-300/16",
    solid: "bg-yellow-400 text-yellow-950 dark:bg-yellow-300 dark:text-yellow-950",
  },
  orange: {
    text: "text-orange-600 dark:text-orange-300",
    soft: "bg-orange-500/14",
    solid: "bg-orange-400 text-orange-950 dark:bg-orange-300 dark:text-orange-950",
  },
  sky: {
    text: "text-sky-600 dark:text-sky-300",
    soft: "bg-sky-500/14",
    solid: "bg-sky-500 text-white dark:text-sky-950",
  },
  // My Media.
  fuchsia: {
    text: "text-fuchsia-600 dark:text-fuchsia-300",
    soft: "bg-fuchsia-500/12 dark:bg-fuchsia-400/14",
    solid: "bg-fuchsia-500 text-white dark:bg-fuchsia-300 dark:text-fuchsia-950",
  },
  // Mind.
  teal: {
    text: "text-teal-600 dark:text-teal-300",
    soft: "bg-teal-500/14 dark:bg-teal-400/14",
    solid: "bg-teal-500 text-white dark:bg-teal-300 dark:text-teal-950",
  },
  slate: {
    text: "text-slate-500 dark:text-slate-300",
    soft: "bg-slate-500/12 dark:bg-slate-400/14",
    solid: "bg-slate-600 text-white dark:bg-slate-300 dark:text-slate-900",
  },
};

/**
 * A picked day: grey with a clear 2px frame – always the most visible day. Frames that mark
 * something (a picked day, a starred item, a pinned note) are all 2px; only the colour differs.
 */
export const SELECTED_DAY = "bg-surface-hover shadow-sm ring-2 ring-slate-400/55 ring-inset dark:ring-white/40";
/**
 * "Now" / "Today" (weather hours and days, the planner's week strip and
 * calendars): quietly marked with a light tint and its label or number in the
 * design's accent (--today = --accent; in Aurora Sky it follows the sky). It never
 * outshines the picked day.
 */
export const TODAY_RING = "bg-today/10";
/** Today while it is also the picked day: picked wins, the coloured number stays. */
export const TODAY_RING_STRONG = SELECTED_DAY;
/** The colour of today's label or number. */
export const TODAY_TEXT = "font-semibold text-today";
/** The word "Today" in a title: the same colour, at the title's own weight. */
/**
 * A toast's action (Undo) in the colour of the section it belongs to – the same
 * as the section's solid buttons. Put on the toast (`classNames.toast`); sonner's
 * own button styles only give way to the variables the Toaster reads.
 */
export const TOAST_TONE = {
  rose: "[--toast-action:var(--color-rose-500)] [--toast-action-fg:white] dark:[--toast-action:var(--color-rose-300)] dark:[--toast-action-fg:var(--color-rose-950)]",
  emerald:
    "[--toast-action:var(--color-emerald-500)] [--toast-action-fg:white] dark:[--toast-action-fg:var(--color-emerald-950)]",
  yellow:
    "[--toast-action:var(--color-yellow-400)] [--toast-action-fg:var(--color-yellow-950)] dark:[--toast-action:var(--color-yellow-300)]",
  orange:
    "[--toast-action:var(--color-orange-400)] [--toast-action-fg:var(--color-orange-950)] dark:[--toast-action:var(--color-orange-300)]",
  teal: "[--toast-action:var(--color-teal-500)] [--toast-action-fg:white] dark:[--toast-action:var(--color-teal-300)] dark:[--toast-action-fg:var(--color-teal-950)]",
  fuchsia:
    "[--toast-action:var(--color-fuchsia-500)] [--toast-action-fg:white] dark:[--toast-action:var(--color-fuchsia-300)] dark:[--toast-action-fg:var(--color-fuchsia-950)]",
} as const;

export const TODAY_COLOR = "text-today";

/**
 * The frame of a focused text field in a section's colour (it sets --field-focus
 * for the fields inside). Elsewhere fields use the accent.
 */
export const FIELD_FOCUS = {
  emerald: "[--field-focus:color-mix(in_oklab,var(--color-emerald-500)_60%,transparent)]",
  // The backlog icon's yellow (deeper ones turn orange as a thin line).
  yellow:
    "[--field-focus:color-mix(in_oklab,var(--color-yellow-400)_80%,transparent)] dark:[--field-focus:color-mix(in_oklab,var(--color-yellow-300)_75%,transparent)]",
  rose: "[--field-focus:color-mix(in_oklab,var(--color-rose-500)_55%,transparent)]",
  // The notes icon's orange, like the yellow above.
  orange:
    "[--field-focus:color-mix(in_oklab,var(--color-orange-500)_80%,transparent)] dark:[--field-focus:color-mix(in_oklab,var(--color-orange-300)_80%,transparent)]",
  fuchsia: "[--field-focus:color-mix(in_oklab,var(--color-fuchsia-500)_55%,transparent)]",
  teal: "[--field-focus:color-mix(in_oklab,var(--color-teal-500)_60%,transparent)] dark:[--field-focus:color-mix(in_oklab,var(--color-teal-300)_70%,transparent)]",
  /** Searches and the quick add fields (shopping, backlog): a quiet grey, like the web search. */
  quiet: "[--field-focus:var(--text-faint)]",
} as const;

/** A starred backlog item: the star filled in the backlog's yellow. */
export const STAR_ON = "fill-current text-yellow-500 dark:text-yellow-300";
/**
 * …and its row: framed (2px – its 1px border plus a 1px ring inside, so nothing moves) and
 * tinted in the same yellow, so it stands out.
 */
export const STARRED_ROW =
  "border-yellow-500/60 ring-1 ring-yellow-500/60 ring-inset bg-yellow-400/[0.09] dark:border-yellow-300/45 dark:ring-yellow-300/45 dark:bg-yellow-300/[0.06]";
/** …and its sheet, opened (`Sheet`'s `frame`). */
export const STARRED_FRAME = "border-yellow-500/60 dark:border-yellow-300/45";

/** A pinned note's sheet, opened: framed in the notes' orange (`Sheet`'s `frame`). */
export const PINNED_FRAME = "border-orange-400/90 dark:border-orange-300/75";
/**
 * …and its card: the same 2px frame – its 1px border plus a 1px outline just inside (a ring
 * wouldn't do: the card's shadow replaces it).
 */
export const PINNED_CARD =
  "border-orange-400/90 outline-1 -outline-offset-2 outline-orange-400/90 dark:border-orange-300/75 dark:outline-orange-300/75";

/** Mind's reminder for today: the same 2px frame, in Mind's teal. */
export const TODAY_CARD =
  "border-teal-500/80 outline-1 -outline-offset-2 outline-teal-500/80 dark:border-teal-300/70 dark:outline-teal-300/70";

/**
 * A section's add button: solid in the section's colour once there is something
 * to add, a soft tint before (a faded solid colour looks muddy on dark backgrounds).
 */
export function addButtonTone(tone: "emerald" | "yellow", ready: boolean): string {
  const styles = TONE_STYLES[tone];
  return ready ? styles.solid : `${styles.soft} ${styles.text} shadow-none disabled:opacity-100`;
}
