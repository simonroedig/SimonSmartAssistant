import type { SectionBlockRow } from "@/data/core";

/**
 * Blocked sections inside apps – YouTube Shorts, Snapchat's Spotlight. The phone
 * recognises one by its markers: names of the screen's parts ("id:reel_recycler") or the
 * name of the picked tab ("sel:Spotlight"), learned on the phone by showing it screens
 * (never what's on them). Enough markers on screen (any for up to three, else half):
 * the app closes, or goes back.
 */
export type SectionAction = "home" | "back";
export type SectionBlock = {
  id: string;
  package: string;
  label: string;
  name: string;
  markers: string[];
  action: SectionAction;
  enabled: boolean;
};

export const ACTION_TEXT: Record<SectionAction, string> = { home: "Closes the app", back: "Goes back" };

/** Built in, ready to use without teaching (they may need teaching after an app update). */
export const SECTION_PRESETS: { package: string; label: string; name: string; markers: string[] }[] = [
  {
    package: "com.google.android.youtube",
    label: "YouTube",
    name: "Shorts",
    markers: ["id:reel_player_page_container", "id:reel_recycler", "id:reel_watch_player"],
  },
];

const MARKER = /^(id|sel):.{1,120}$/;

export function readSection(row: SectionBlockRow): SectionBlock {
  const markers = (Array.isArray(row.markers) ? row.markers : []).filter(
    (m): m is string => typeof m === "string" && MARKER.test(m),
  );
  return {
    id: row.id,
    package: row.package,
    label: row.label,
    name: row.name,
    markers,
    action: row.action === "back" ? "back" : "home",
    enabled: row.enabled,
  };
}

/** How many markers must be on screen. */
export function markersNeeded(count: number): number {
  return count <= 3 ? 1 : Math.ceil(count / 2);
}

/** What the phone gets: the sections that are on. */
export function sectionsForPhone(sections: SectionBlock[]) {
  return sections
    .filter((s) => s.enabled && s.markers.length > 0)
    .map((s) => ({ id: s.id, package: s.package, name: s.name, markers: s.markers, action: s.action }));
}

export type PhoneSection = ReturnType<typeof sectionsForPhone>[number];

/** Markers learned on the phone, cleaned up for storing (at most 60). */
export function cleanMarkers(markers: unknown): string[] {
  if (!Array.isArray(markers)) return [];
  const unique = [...new Set(markers.filter((m): m is string => typeof m === "string" && MARKER.test(m)))];
  return unique.slice(0, 60);
}
