import { describe, expect, it } from "vitest";
import type { SectionBlockRow } from "@/data/core";
import { cleanMarkers, markersNeeded, readSection, sectionsForPhone } from "./sections";

const row = (patch: Partial<SectionBlockRow>): SectionBlockRow => ({
  id: "1",
  user_id: "u",
  package: "com.snapchat.android",
  label: "Snapchat",
  name: "Spotlight",
  markers: ["id:spotlight_feed", "sel:Spotlight"],
  action: "home",
  enabled: true,
  created_at: "",
  updated_at: "",
  ...patch,
});

describe("blocked sections", () => {
  it("reads a stored section, leaving odd markers out", () => {
    const section = readSection(row({ markers: ["id:a", "nope", 3, "sel:Spotlight"], action: "x" }));
    expect(section.markers).toEqual(["id:a", "sel:Spotlight"]);
    expect(section.action).toBe("home");
  });

  it("needs any marker of a few, else half of them", () => {
    expect(markersNeeded(1)).toBe(1);
    expect(markersNeeded(3)).toBe(1);
    expect(markersNeeded(4)).toBe(2);
    expect(markersNeeded(9)).toBe(5);
  });

  it("hands the phone only what's on", () => {
    const on = readSection(row({}));
    const off = readSection(row({ id: "2", enabled: false }));
    expect(sectionsForPhone([on, off])).toEqual([
      { id: "1", package: "com.snapchat.android", name: "Spotlight", markers: on.markers, action: "home" },
    ]);
  });

  it("cleans learned markers: unique, well-formed, at most 60", () => {
    expect(cleanMarkers(["id:a", "id:a", "x", null, "sel:B"])).toEqual(["id:a", "sel:B"]);
    expect(cleanMarkers(Array.from({ length: 80 }, (_, i) => `id:m${i}`))).toHaveLength(60);
    expect(cleanMarkers("id:a")).toEqual([]);
  });
});
