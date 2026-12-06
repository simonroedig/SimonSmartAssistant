import { describe, expect, it } from "vitest";
import { batteryAlert } from "./battery";

describe("batteryAlert", () => {
  it("stays quiet above the level, while charging, or when switched off", () => {
    expect(batteryAlert({ level: 16, charging: false }, 15)).toBeNull();
    expect(batteryAlert({ level: 3, charging: true }, 15)).toBeNull();
    expect(batteryAlert({ level: 3, charging: false }, 0)).toBeNull();
    expect(batteryAlert(null, 15)).toBeNull();
  });

  it("grows more urgent the lower it gets", () => {
    expect(batteryAlert({ level: 15, charging: false }, 15)).toBe("low");
    expect(batteryAlert({ level: 9, charging: false }, 15)).toBe("low");
    expect(batteryAlert({ level: 8, charging: false }, 15)).toBe("lower");
    expect(batteryAlert({ level: 13, charging: false }, 25)).toBe("low");
    expect(batteryAlert({ level: 12, charging: false }, 25)).toBe("lower");
    expect(batteryAlert({ level: 5, charging: false }, 10)).toBe("critical");
  });
});
