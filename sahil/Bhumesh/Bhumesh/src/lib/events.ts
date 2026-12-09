/**
 * In-process event bus for Server-Sent Events.
 *
 * Deliberately in-process: the gateway and the cloud are the same machine in
 * this prototype, so there is no broker to run and nothing to misconfigure at
 * the venue. The bus also keeps a short ring buffer so a client that reconnects
 * can catch up on what it missed.
 */

export interface BusEvent {
  type: string;
  payload?: unknown;
  ts: number;
}

type Listener = (event: BusEvent) => void;

type BusGlobal = typeof globalThis & {
  __bhumeshBus?: { listeners: Set<Listener>; ring: BusEvent[] };
};

const g = globalThis as BusGlobal;

function bus(): { listeners: Set<Listener>; ring: BusEvent[] } {
  if (!g.__bhumeshBus) g.__bhumeshBus = { listeners: new Set(), ring: [] };
  return g.__bhumeshBus;
}

export function broadcast(type: string, payload?: unknown): void {
  const event: BusEvent = { type, payload, ts: Date.now() };
  const b = bus();
  b.ring.push(event);
  if (b.ring.length > 120) b.ring.shift();
  for (const listener of b.listeners) {
    try {
      listener(event);
    } catch {
      // A broken client must never break the ingest path.
    }
  }
}

export function subscribe(listener: Listener): () => void {
  const b = bus();
  b.listeners.add(listener);
  return () => b.listeners.delete(listener);
}

export function recentEvents(limit = 40): BusEvent[] {
  return bus().ring.slice(-limit);
}

export function listenerCount(): number {
  return bus().listeners.size;
}
