import { describe, expect, it } from "vitest";
import type { SectionBlockRow } from "@/data/core";
import { markersNeeded, presetOf, readSection, SECTION_PRESETS, sectionsForPhone } from "./sections";

const row = (patch: Partial<SectionBlockRow>): SectionBlockRow => ({
  id: "1",
  user_id: "u",
  package: "com.example.app",
  label: "Example",
  name: "Feed",
  markers: ["id:feed", "txt:For you"],
  action: "home",
  enabled: true,
  created_at: "",
  updated_at: "",
  ...patch,
});

describe("blocked sections", () => {
  it("reads a stored section, leaving odd markers out", () => {
    const section = readSection(row({ markers: ["id:a", "nope", 3, "sel:Spotlight", "txt:Discover"], action: "x" }));
    expect(section.markers).toEqual(["id:a", "sel:Spotlight", "txt:Discover"]);
    expect(section.action).toBe("home");
  });

  it("needs any marker of a few, else half of them", () => {
    expect(markersNeeded(1)).toBe(1);
    expect(markersNeeded(3)).toBe(1);
    expect(markersNeeded(4)).toBe(2);
    expect(markersNeeded(9)).toBe(5);
  });

  it("hands the phone only what's on – with a preset's current markers", () => {
    const custom = readSection(row({}));
    const off = readSection(row({ id: "2", enabled: false }));
    const spotlight = readSection(
      row({ id: "3", package: "com.snapchat.android", name: "Spotlight", markers: ["sel:Old"] }),
    );
    expect(sectionsForPhone([custom, off, spotlight])).toEqual([
      { id: "1", package: "com.example.app", name: "Feed", markers: ["id:feed", "txt:For you"], action: "home" },
      { id: "3", package: "com.snapchat.android", name: "Spotlight", markers: ["id:spotlight_container", "id:upp-subscriber-count"], action: "home" },
    ]);
  });

  it("has well-formed presets, one per app and name", () => {
    const keys = SECTION_PRESETS.map((p) => `${p.package}/${p.name}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const preset of SECTION_PRESETS) {
      expect(preset.markers.every((m) => /^(id|sel|txt):.{1,120}$/.test(m))).toBe(true);
      expect(presetOf(preset)).toBe(preset);
    }
  });
});
