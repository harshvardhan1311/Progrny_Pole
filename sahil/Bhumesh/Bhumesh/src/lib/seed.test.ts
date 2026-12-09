import { describe, expect, it } from "vitest";
import { DEMO_VILLAGE, buildSeed, normalizePlotVillage } from "./seed";

describe("seeded district demo coverage", () => {
  it("uses Jammu cleanly across DEMO_VILLAGE and seeded plots with no Bhalwal strings", () => {
    expect(DEMO_VILLAGE.name).toBe("Jammu");
    expect(DEMO_VILLAGE.block).toBe("Jammu");
    expect(DEMO_VILLAGE.district).toBe("Jammu");
    const seed = buildSeed(new Date("2026-11-28T10:00:00Z"));
    for (const p of seed.plots) {
      expect(p.village).toBe("Jammu");
      expect(p.village.toLowerCase()).not.toContain("bhalwal");
    }
    expect(normalizePlotVillage({ ...seed.plots[0], village: "Bhalwal" }).village).toBe("Jammu");
    expect(normalizePlotVillage({ ...seed.plots[0], village: "Akhal" }).village).toBe("Akhal");
  });

  it("provides one poled field for each Jammu crop without cross-crop CRI leakage", () => {
    const seed = buildSeed(new Date("2026-11-28T10:00:00Z"));
    expect(seed.plots.map((p) => p.crop)).toEqual(["wheat", "mustard", "paddy"]);
    const plotB = seed.plots.find((p) => p.id === "plot-b");
    expect(plotB?.farmer).toBe("Mohan Singh");
    expect(plotB?.variety).toBe("RH-749");
    const seasonB = seed.seasons.find((s) => s.id === "season-b-2526");
    expect(seasonB?.crop).toBe("mustard");
    const adviceB = seed.advice.find((a) => a.plotId === "plot-b");
    expect(adviceB?.body.toLowerCase()).not.toContain("crown-root initiation");
  });
});
