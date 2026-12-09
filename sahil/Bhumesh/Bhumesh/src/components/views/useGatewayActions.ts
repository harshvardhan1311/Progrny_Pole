"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CommandState, FieldSnapshot, Pole, WaterDecision } from "@/lib/types";
import {
  GatewayError,
  RequestLane,
  boundedJson,
  commandAcknowledged,
  nextEnvelope,
  postOptions,
  sourceReady,
  validCommand,
} from "@/components/farmer/safety";
import {
  formatGatewayActionError,
  resolveBenchValveMinutes,
  runSimulatedPourChain,
  type FaultKind,
  type PendingFault,
} from "./dashboardActions";

export interface ActionNotice {
  tone: "ok" | "warn" | "danger";
  text: string;
}

export function useGatewayActions(snapshot: FieldSnapshot, onRefresh?: () => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const [faults, setFaults] = useState<PendingFault[]>([]);
  const laneRef = useRef(new RequestLane());
  const mountedRef = useRef(true);
  const taskIdRef = useRef(0);

  const loadPendingFaults = useCallback(async () => {
    try {
      const res = await fetch("/api/sim/pending?since=0", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { faults?: PendingFault[] };
      if (mountedRef.current && Array.isArray(data.faults)) {
        setFaults(data.faults);
      }
    } catch {
      // Transient polling failures stay silent; explicit user actions surface errors.
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadPendingFaults();
    const timer = setInterval(() => void loadPendingFaults(), 6_000);
    return () => {
      mountedRef.current = false;
      clearInterval(timer);
      laneRef.current.cancel();
    };
  }, [loadPendingFaults]);

  const postSafe = useCallback(async (path: string, body: unknown) => {
    const token = laneRef.current.begin();
    const res = await boundedJson<{ ok?: boolean; accepted?: boolean; code?: string }>(
      path,
      postOptions(body),
      token.signal,
    );
    if (res.accepted === false || res.code === "obsolete-command") {
      throw new GatewayError("gateway rejected command", 409, res.code ?? "obsolete-command");
    }
    return res;
  }, []);

  const runTask = useCallback(
    async (label: string, fn: () => Promise<ActionNotice>) => {
      const id = ++taskIdRef.current;
      setBusy(label);
      setNotice(null);
      try {
        const result = await fn();
        if (mountedRef.current && taskIdRef.current === id) {
          setNotice(result);
          onRefresh?.();
          void loadPendingFaults();
        }
      } catch (err) {
        if (mountedRef.current && taskIdRef.current === id) {
          setNotice({ tone: "danger", text: formatGatewayActionError(err) });
        }
      } finally {
        if (mountedRef.current && taskIdRef.current === id) setBusy(null);
      }
    },
    [onRefresh, loadPendingFaults],
  );

  const openValve = useCallback(
    (pole: Pole, decision: WaterDecision | undefined) => {
      const res = resolveBenchValveMinutes(decision, pole.mode);
      if (!res.ok) {
        setNotice({ tone: "warn", text: res.reason });
        return;
      }
      const sentAt = Date.now();
      if (!sourceReady(snapshot, pole, sentAt)) {
        setNotice({ tone: "warn", text: "Pole telemetry is stale — wait for next frame or clear gateway-offline fault." });
        return;
      }
      void runTask("valve-open", async () => {
        const data = (await postSafe("/api/command", {
          nodeId: pole.nodeId,
          valve: "open",
          minutes: res.minutes,
          ...nextEnvelope(pole.nodeId),
        })) as { ok?: boolean; command?: CommandState };
        if (
          data.ok !== true ||
          !validCommand(data.command, pole.nodeId, Date.now()) ||
          !commandAcknowledged(data, pole.nodeId, "open", sentAt)
        ) {
          throw new GatewayError("Gateway did not confirm valve open.", 502, "unacknowledged");
        }
        return {
          tone: "ok",
          text: res.isBench
            ? `Bench-test valve opened on node ${pole.nodeId} (${res.minutes} min).`
            : `Irrigation valve scheduled on node ${pole.nodeId} (${Math.round(res.minutes)} min).`,
        };
      });
    },
    [snapshot, runTask, postSafe],
  );

  const closeValve = useCallback(
    (nodeId: number) => {
      const sentAt = Date.now();
      void runTask("valve-close", async () => {
        const data = (await postSafe("/api/command", {
          nodeId,
          valve: "close",
          ...nextEnvelope(nodeId),
        })) as { ok?: boolean; command?: CommandState };
        if (
          data.ok !== true ||
          !validCommand(data.command, nodeId, Date.now()) ||
          !commandAcknowledged(data, nodeId, "close", sentAt)
        ) {
          throw new GatewayError("Gateway did not confirm stop valve.", 502, "unacknowledged");
        }
        return { tone: "ok", text: `Stop valve confirmed for node ${nodeId}.` };
      });
    },
    [runTask, postSafe],
  );

  const pourWater = useCallback(
    (pole: Pole, litres = 2) => {
      if (pole.mode === "live") {
        setNotice({ tone: "warn", text: "Virtual pour applies only to simulated twin poles." });
        return;
      }
      void runTask("pour", async () => {
        await runSimulatedPourChain(postSafe, pole.nodeId, litres);
        return { tone: "ok", text: `Poured ${litres} L and stepped twin simulation for node ${pole.nodeId}.` };
      });
    },
    [runTask, postSafe],
  );

  const drySoil = useCallback(
    (pole: Pole, drySteps = 12) => {
      if (pole.mode === "live") {
        setNotice({ tone: "warn", text: "Accelerated drying applies only to simulated twin poles." });
        return;
      }
      void runTask("dry", async () => {
        await postSafe("/api/sim/tick", { drySteps, dryNodeId: pole.nodeId });
        return { tone: "ok", text: `Simulated soil drying stepped on node ${pole.nodeId}.` };
      });
    },
    [runTask, postSafe],
  );

  const runTick = useCallback(
    (steps = 1) => {
      void runTask("tick", async () => {
        await postSafe("/api/sim/tick", { steps });
        return { tone: "ok", text: `Advanced simulation ${steps} tick(s).` };
      });
    },
    [runTask, postSafe],
  );

  const injectFault = useCallback(
    (nodeId: number, kind: FaultKind) => {
      void runTask(`fault-${kind}`, async () => {
        await postSafe("/api/sim/fault", { nodeId, kind });
        if (kind !== "gateway-offline") {
          await postSafe("/api/sim/tick", { steps: 1 });
        }
        return {
          tone: kind === "none" ? "ok" : "warn",
          text: kind === "none" ? `Cleared fault on node ${nodeId}.` : `Injected ${kind} fault on node ${nodeId} (30 s window).`,
        };
      });
    },
    [runTask, postSafe],
  );

  const triggerSiren = useCallback(
    (pole: Pole, seconds = 4) => {
      const sentAt = Date.now();
      if (!sourceReady(snapshot, pole, sentAt)) {
        setNotice({ tone: "warn", text: "Pole telemetry is stale — wait for next frame or clear gateway-offline fault." });
        return;
      }
      void runTask("siren", async () => {
        const data = (await postSafe("/api/command", {
          nodeId: pole.nodeId,
          siren: true,
          seconds,
          ...nextEnvelope(pole.nodeId),
        })) as { ok?: boolean; command?: CommandState };
        if (
          data.ok !== true ||
          !validCommand(data.command, pole.nodeId, Date.now()) ||
          !data.command.siren
        ) {
          throw new GatewayError("Gateway did not confirm siren activation.", 502, "unacknowledged");
        }
        return { tone: "ok", text: `Test siren activated on node ${pole.nodeId} (${seconds} s).` };
      });
    },
    [snapshot, runTask, postSafe],
  );

  return {
    busy,
    notice,
    faults,
    loadPendingFaults,
    openValve,
    closeValve,
    pourWater,
    drySoil,
    runTick,
    injectFault,
    triggerSiren,
    postSafe,
    runTask,
  };
}
