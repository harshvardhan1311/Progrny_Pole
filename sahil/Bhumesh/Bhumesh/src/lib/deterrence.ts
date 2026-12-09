/**
 * Emulated animal deterrence — pure decision layer.
 *
 * No PIR, siren or strobe hardware is connected. This module turns a validated
 * command into the next output state and event log; persistence lives in
 * `store.ts` and the HTTP adapter in `app/api/deterrence/route.ts`.
 */

import type { DeterrenceEvent, DeterrenceState, MutationEnvelope } from "./types";

/** Response cap; the table is pruned to the same number per node. */
export const MAX_DETERRENCE_EVENTS = 50;

/**
 * Three fixed output patterns. They are a hypothesis about what might unsettle
 * an animal, not a validated deterrence protocol — the prototype has no field
 * trials and no connected actuators.
 */
export const DETERRENCE_PATTERNS = [
  "P1 · 1.2 Hz flash · 2-tone sweep",
  "P2 · 1.6 Hz flash · 3-tone sweep",
  "P3 · 2.1 Hz flash · 3-tone sweep",
] as const;

export type DeterrencePattern = (typeof DETERRENCE_PATTERNS)[number];

/**
 * Battery-cost assumptions, never a measurement.
 *
 * A 12 V 7 Ah lead-acid pack is 84 Wh nominal; we assume 80% is usable
 * (67.2 Wh). The emulated loads are a 15 W siren and a 5 W strobe.
 */
export const BATTERY_USABLE_WH = 12 * 7 * 0.8;
export const SIREN_W = 15;
export const STROBE_W = 5;

export interface DeterrenceCommand extends MutationEnvelope {
  nodeId: number;
  action: "start" | "stop" | "auto" | "detect-sim";
  siren?: boolean;
  strobe?: boolean;
  seconds?: number;
  autoArmed?: boolean;
}

export interface DeterrenceResolution {
  state: DeterrenceState;
  events: DeterrenceEvent[];
}

export function defaultDeterrenceState(nodeId: number): DeterrenceState {
  return {
    nodeId,
    siren: false,
    strobe: false,
    until: null,
    pattern: null,
    mode: "manual",
    autoArmed: false,
    updatedAt: 0,
  };
}

/**
 * Deterministic from node and whole second, so the same command at the same
 * instant picks the same pattern and tests can reproduce an event exactly.
 */
export function patternFor(nodeId: number, now: number): DeterrencePattern {
  const seed = Math.abs(nodeId * 31 + Math.floor(now / 1000));
  return DETERRENCE_PATTERNS[seed % DETERRENCE_PATTERNS.length];
}

/**
 * Estimated state-of-charge cost for one event, rounded to 0.1 percentage
 * point. Uses the attempted outputs and seconds, so an expired event still
 * reports what it would have drawn. This is an estimate, never a measurement.
 */
export function estimateBatteryCostPct(event: DeterrenceEvent | null): number {
  if (!event) return 0;
  const watts = (event.siren ? SIREN_W : 0) + (event.strobe ? STROBE_W : 0);
  if (watts === 0 || event.seconds <= 0) return 0;
  const wh = (watts * event.seconds) / 3600;
  return Math.round((wh / BATTERY_USABLE_WH) * 1000) / 10;
}

function closeOpen(
  events: DeterrenceEvent[],
  outcomeFor: (event: DeterrenceEvent) => DeterrenceEvent["outcome"],
  note?: string,
): DeterrenceEvent[] {
  return events.map(event => event.outcome !== "pending" ? event : {
    ...event, outcome: outcomeFor(event),
    ...(note ? { note: [event.note, note].filter(Boolean).join("; ") } : {}),
  });
}

/**
 * Expiry is authoritative: when `until` has passed, outputs are off and the
 * open event is closed. Called before every read and write so a client clock
 * or a missed timer cannot keep an emulated output "on".
 */
export function resolveExpiry(
  state: DeterrenceState,
  events: DeterrenceEvent[],
  now: number,
): DeterrenceResolution {
  if (state.until === null || now < state.until) return { state, events };
  return {
    state: {
      ...state,
      siren: false,
      strobe: false,
      until: null,
      pattern: null,
      updatedAt: now,
    },
    // A timer cannot observe an animal leaving. Even explicit simulated motion
    // closes as expired unless a separate explicit simulation says otherwise.
    events: closeOpen(events, () => "expired"),
  };
}

export function applyDeterrence(
  state: DeterrenceState,
  events: DeterrenceEvent[],
  command: DeterrenceCommand,
  now: number,
): DeterrenceResolution {
  // Close a stale pending event first so a new command cannot inherit it.
  const resolved = resolveExpiry(state, events, now);
  const base = resolved.state;

  switch (command.action) {
    case "start": {
      const siren = command.siren === true;
      const strobe = command.strobe === true;
      const seconds = command.seconds;
      if (!siren && !strobe) throw new Error("start requires siren or strobe");
      if (seconds === undefined || !Number.isInteger(seconds) || seconds < 1 || seconds > 300) {
        throw new Error("start requires whole seconds between 1 and 300");
      }
      const pattern = patternFor(command.nodeId, now);
      const event = makeEvent(command.nodeId, now, {
        seconds,
        siren,
        strobe,
        pattern,
        trigger: "manual",
      });
      return {
        state: {
          ...base,
          nodeId: command.nodeId,
          siren,
          strobe,
          until: now + seconds * 1000,
          pattern,
          mode: "manual",
          updatedAt: now,
        },
        events: [event, ...closeOpen(resolved.events, () => "stopped", "superseded by a newer output run")].slice(0, MAX_DETERRENCE_EVENTS),
      };
    }

    case "stop":
      return {
        state: {
          ...base,
          nodeId: command.nodeId,
          siren: false,
          strobe: false,
          until: null,
          pattern: null,
          updatedAt: now,
        },
        events: closeOpen(resolved.events, () => "stopped"),
      };

    case "auto":
      // Intent only. No timer and no fake PIR detection.
      return {
        state: {
          ...base,
          nodeId: command.nodeId,
          autoArmed: command.autoArmed === true,
          updatedAt: now,
        },
        events: resolved.events,
      };

    case "detect-sim": {
      if (!base.autoArmed) throw new Error("auto-disarmed");
      const pattern = patternFor(command.nodeId, now);
      const event = makeEvent(command.nodeId, now, {
        seconds: 20,
        siren: true,
        strobe: true,
        pattern,
        trigger: "auto-sim",
        note: "Simulated motion event — no PIR is connected",
      });
      return {
        state: {
          ...base,
          nodeId: command.nodeId,
          siren: true,
          strobe: true,
          until: now + 20_000,
          pattern,
          mode: "auto",
          updatedAt: now,
        },
        events: [event, ...closeOpen(resolved.events, () => "stopped", "superseded by a newer output run")].slice(0, MAX_DETERRENCE_EVENTS),
      };
    }

    default: {
      const action: never = command.action;
      throw new Error(`unknown deterrence action: ${String(action)}`);
    }
  }
}

interface EventInput {
  seconds: number;
  siren: boolean;
  strobe: boolean;
  pattern: string;
  trigger: DeterrenceEvent["trigger"];
  note?: string;
}

function makeEvent(
  nodeId: number,
  now: number,
  input: EventInput,
): DeterrenceEvent {
  return {
    id: `deterrence-${crypto.randomUUID()}`,
    nodeId,
    timestamp: now,
    seconds: input.seconds,
    siren: input.siren,
    strobe: input.strobe,
    pattern: input.pattern,
    trigger: input.trigger,
    outcome: "pending",
    ...(input.note === undefined ? {} : { note: input.note }),
  };
}
