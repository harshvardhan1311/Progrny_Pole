import { describe, expect, it } from "vitest";
import { applyDeterrence, defaultDeterrenceState } from "./deterrence";

describe("demonstrated overlapping Guard event regression", () => {
  it("leaves no pending event after replacing an active run and issuing STOP", () => {
    const first = applyDeterrence(defaultDeterrenceState(3), [], {
      nodeId: 3, action: "start", siren: true, strobe: true, seconds: 60,
    }, 1000);
    const second = applyDeterrence(first.state, first.events, {
      nodeId: 3, action: "start", siren: false, strobe: true, seconds: 20,
    }, 2000);
    const stopped = applyDeterrence(second.state, second.events, { nodeId: 3, action: "stop" }, 3000);
    expect(stopped.state.siren).toBe(false);
    expect(stopped.state.strobe).toBe(false);
    expect(stopped.events).toHaveLength(2);
    expect(stopped.events.filter(event => event.outcome === "pending")).toEqual([]);
  });
});
