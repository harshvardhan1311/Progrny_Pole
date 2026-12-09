import { describe, expect, it } from "vitest";
import { START_LIMIT_VARS, cautionText, commandFailureCopy, knownClassLabel, splitStageKey, alertBelongsTo, sourceAlertText, speechCopy, todaySpeech, selectedPlotId } from "./messages";
import { GatewayError } from "./safety";
import type { Alert } from "@/lib/types";
import { t } from "@/lib/i18n";
import { MAX_START_INPUT_AGE_MS } from "@/lib/freshness";

describe("localized safety copy", () => {
  it("never exposes upstream English as the Hindi or Dogri critical message", () => {
    for (const lang of ["hi", "doi"] as const) {
      for (const raw of ["unknown node", "Calibrated confidence 30% is below the 80% acceptance floor.", "Thumbnail upload failed: HTTP 500", "anything unrecognized"]) {
        const copy = cautionText(lang, raw);
        expect(copy).not.toContain(raw);
        expect(copy).toMatch(/[\u0900-\u097f]/);
      }
      expect(knownClassLabel(lang, 999)).toMatch(/[\u0900-\u097f]/);
    }
  });
  it("maps returned split stages by name rather than array position", () => {
    expect(splitStageKey("Second irrigation")).toBe("fert.stage.second");
    expect(splitStageKey("Basal (sowing)")).toBe("fert.stage.basal");
    expect(splitStageKey("Made-up timing")).toBeNull();
  });
  it("includes the source even when excluded from affected recipients", () => {
    const alert = { plotId: "source", affectedPlotIds: ["recipient"] } as Alert;
    expect(alertBelongsTo(alert, "source")).toBe(true);
    expect(alertBelongsTo(alert, "recipient")).toBe(true);
    expect(alertBelongsTo(alert, "other")).toBe(false);
    expect(sourceAlertText("hi", "leaf")).not.toBe(t("hi", "alert.message", { label: "leaf", dir: "W", speed: 5 }));
  });
  it("Dogri speech uses separately constructed Hindi copy", () => {
    expect(speechCopy("doi", "डोगरी पाठ", "हिंदी पाठ")).toBe("हिंदी पाठ");
    expect(speechCopy("en", "English", "हिंदी पाठ")).toBe("English");
  });
  it("builds Hindi summary from Hindi templates, not the visible Dogri strings", () => {
    const hindi = todaySpeech("hi", null, []);
    expect(hindi).toContain(t("hi", "today.leadNone"));
    expect(hindi).toContain(t("hi", "today.sourceLine"));
    expect(speechCopy("doi", todaySpeech("doi", null, []), hindi)).toBe(hindi);
  });
  it("validates stored field IDs against the snapshot and handles an empty snapshot", () => {
    const plots = [{ id: "a" }, { id: "b" }];
    expect(selectedPlotId("b", plots)).toBe("b");
    expect(selectedPlotId("deleted", plots)).toBe("a");
    expect(selectedPlotId(null, plots)).toBe("a");
    expect(selectedPlotId("b", [])).toBeNull();
  });
  it("label-only keys have no raw placeholders in any language", () => {
    for (const lang of ["en", "hi", "doi"] as const) {
      for (const key of ["water.stopTimeLabel", "water.elapsedLabel", "water.remainingLabel", "crop.stageLabel", "crop.sownLabel"]) {
        expect(t(lang, key)).not.toMatch(/[{}]/);
        expect(t(lang, key)).not.toBe(key);
      }
    }
  });
});

describe("failed-command copy", () => {
  it("explains a stale-input rejection instead of the generic message", () => {
    for (const generic of ["water.notConfirmed", "water.stopNotConfirmed", "guard.notConfirmed"]) {
      const chosen = commandFailureCopy(new GatewayError("gateway request rejected", 409, "stale-input"), generic);
      expect(chosen.key).toBe("safety.staleInput");
      expect(chosen.key).not.toBe(generic);
      expect(chosen.vars).toEqual({ n: MAX_START_INPUT_AGE_MS / 60_000 });
    }
  });
  it("keeps the caller's generic message for every other failure", () => {
    const others = [
      new GatewayError("gateway request rejected", 409, "request-id-conflict"),
      new GatewayError("gateway request rejected", 409, "obsolete-command"),
      new GatewayError("gateway request rejected", 502),
      new Error("not acknowledged"),
      "gateway request rejected",
    ];
    for (const error of others) expect(commandFailureCopy(error, "water.notConfirmed")).toEqual({ key: "water.notConfirmed" });
  });
  it("builds the stale copy from the shared minute limit in every language", () => {
    for (const lang of ["en", "hi", "doi"] as const) {
      const copy = t(lang, "safety.staleInput", START_LIMIT_VARS);
      expect(copy).toContain(`${START_LIMIT_VARS.n} min`);
      expect(copy).not.toContain("{n}");
      expect(copy).not.toBe(t(lang, "water.notConfirmed"));
      expect(copy).not.toBe(t(lang, "guard.notConfirmed"));
    }
  });
});
