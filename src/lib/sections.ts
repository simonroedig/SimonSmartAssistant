import type { SectionBlockRow } from "@/data/core";

/**
 * Blocked sections inside apps – YouTube Shorts, Snapchat's Spotlight. The phone
 * recognises one by its markers, fixed words of the app's own layout: the name of a part
 * of the screen ("id:reel_recycler"), a picked tab ("sel:Spotlight") or a heading
 * ("txt:Discover"). Only these are looked for; nothing else on the screen is kept. Enough
 * of them on screen (any for up to three, else half): the app closes, or goes back.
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

export type SectionPreset = {
  package: string;
  label: string;
  name: string;
  markers: string[];
  action: SectionAction;
};

/**
 * The sections there are. The markers follow the open-source blockers Nudge (YouTube) and
 * Snapwall (Snapchat); the phone always gets these, so an update here reaches saved ones.
 */
export const SECTION_PRESETS: SectionPreset[] = [
  {
    package: "com.google.android.youtube",
    label: "YouTube",
    name: "Shorts",
    markers: ["id:reel_player_page_container", "id:reel_recycler", "id:reel_watch_player"],
    // Closing would leave the short playing in YouTube's mini player; back stays in the app.
    action: "back",
  },
  // Snapchat's tabs are labelled at the bottom; the picked one is "selected". (German too.)
  {
    package: "com.snapchat.android",
    label: "Snapchat",
    name: "Stories",
    markers: ["sel:Stories", "sel:Storys"],
    action: "home",
  },
  { package: "com.snapchat.android", label: "Snapchat", name: "Spotlight", markers: ["sel:Spotlight"], action: "home" },
  {
    package: "com.snapchat.android",
    label: "Snapchat",
    name: "Discover",
    markers: ["txt:Discover", "txt:Entdecken"],
    action: "home",
  },
];

const MARKER = /^(id|sel|txt):.{1,120}$/;

export function presetOf(section: Pick<SectionBlock, "package" | "name">): SectionPreset | undefined {
  return SECTION_PRESETS.find((p) => p.package === section.package && p.name === section.name);
}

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

/** What the phone gets: the sections that are on – a preset's markers as they are now. */
export function sectionsForPhone(sections: SectionBlock[]) {
  return sections
    .map((s) => ({ ...s, markers: presetOf(s)?.markers ?? s.markers }))
    .filter((s) => s.enabled && s.markers.length > 0)
    .map((s) => ({ id: s.id, package: s.package, name: s.name, markers: s.markers, action: s.action }));
}

export type PhoneSection = ReturnType<typeof sectionsForPhone>[number];
