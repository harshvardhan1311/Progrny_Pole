import { z } from "zod";

export const safeId = z.string().regex(/^[a-z0-9-]{6,64}$/i);
const refId = z.string().regex(/^[a-z0-9-]{1,64}$/i);
export const finite = (min: number, max: number) => z.number().finite().min(min).max(max);
export const classCode = z.number().int().refine((n) => [0, 1, 2, 3, 4, 5, 6, 7, 255].includes(n), "unknown class code");
export const nodeId = finite(1, 255).int();
const probability = finite(0, 1);
export const diagnoseSchema = z.object({
  id: safeId.optional(), plotId: refId, poleId: refId.optional(),
  classCode, confidence: probability, abstained: z.boolean(), oodScore: finite(0, 2).default(0),
  top3: z.array(z.object({ classCode, label: z.string().min(1).max(100), p: probability }).strict()).max(3).default([]),
  latencyMs: finite(0, 600_000).optional(), source: z.enum(["pole", "gateway", "demo"]).default("gateway"),
  saliency: z.array(z.array(probability).min(1).max(32)).min(1).max(32).optional(),
  imageRef: z.string().max(120).regex(/^\/api\/shot\/[a-z0-9-]{6,64}(?:\?v=\d{1,6})?$/i).optional(),
}).strict().refine((b) => !b.imageRef || (b.id && b.imageRef.split("?")[0] === `/api/shot/${b.id}`), "imageRef must match diagnosis id");
export const expertSchema = z.object({ id: safeId, verdict: z.string().min(1).max(200).optional(), classCode: classCode.optional(), note: z.string().max(2000).optional() }).strict();
// Bounded to 24 hours in this prototype; includes the seeded paddy 240-minute recommendation.
const mutationFields = {
  requestId: z.string().trim().min(1).max(128).optional(),
  clientId: z.string().trim().min(1).max(128).optional(),
  sequence: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
};
const completeEnvelope = (body: { requestId?: string; clientId?: string; sequence?: number }) =>
  [body.requestId, body.clientId, body.sequence].every(value => value === undefined) ||
  [body.requestId, body.clientId, body.sequence].every(value => value !== undefined);
export const commandSchema = z.object({ nodeId: nodeId.default(1), siren: z.boolean().optional(), seconds: finite(1, 300).optional(), valve: z.enum(["open", "close"]).optional(), minutes: finite(0.2, 1440).optional(), water: z.boolean().optional(), ...mutationFields }).strict()
  .refine(completeEnvelope, "requestId, clientId and sequence must be supplied together")
  .refine((b) => b.siren !== undefined || b.valve !== undefined || b.water !== undefined, "command required");
export const deterrenceSchema = z.object({
  // Shape validates the wire range; existence belongs to the coordinator (404),
  // not a hard-coded count of the three seeded demo poles (formerly 400).
  nodeId,
  action: z.enum(["start", "stop", "auto", "detect-sim"]),
  siren: z.boolean().optional(),
  strobe: z.boolean().optional(),
  seconds: z.number().int().min(1).max(300).optional(),
  autoArmed: z.boolean().optional(),
  ...mutationFields,
}).strict()
  .refine(completeEnvelope, "requestId, clientId and sequence must be supplied together")
  .refine((b) => b.action !== "start" || b.siren === true || b.strobe === true, { message: "start requires siren or strobe", path: ["siren"] })
  .refine((b) => b.action !== "start" || b.seconds !== undefined, { message: "start requires seconds", path: ["seconds"] });
export const waterSchema = z.object({ nodeId: nodeId.default(2), litres: finite(0.01, 100_000).default(2), source: z.enum(["real", "virtual"]).default("virtual") }).strict();
export const faultSchema = z.object({ nodeId: nodeId.default(2), kind: z.enum(["packet-loss", "low-battery", "sensor-fail", "gateway-offline", "none"]) }).strict();
export const tickSchema = z.object({ steps: finite(1, 40).int().default(1), drySteps: finite(1, 40).int().optional(), dryNodeId: nodeId.optional() }).strict();
export const resetSchema = z.object({}).strict();
export const shotSchema = z.object({ id: safeId, dataUrl: z.string().max(540_000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/) }).strict();
const sensor = (min: number, max: number) => finite(min, max).nullable().optional();
export const readingSchema = z.object({
  nodeId, seq: finite(0, 65535).int().optional(), timestamp: finite(0, 8_640_000_000_000_000).optional(),
  soil15: sensor(0, 100), soil45: sensor(0, 100), airTemp: sensor(-50, 80), rh: sensor(0, 100),
  light: sensor(0, 65535), soilTemp: sensor(-50, 80), battery: sensor(0, 6), rssi: sensor(-150, 0), snr: sensor(-30, 30),
  diseaseClass: classCode.optional(), confidence: finite(0, 100).optional(), flags: finite(0, 63).int().optional(),
  hopCount: finite(1, 15).int().optional(), sf: finite(7, 12).int().optional(), airtimeMs: finite(0, 60_000).optional(),
  rssiDbm: finite(-150, 0).optional(), snrDb: finite(-30, 30).optional(),
}).strict();
export const ingestSchema = z.union([
  z.object({ hex: z.string().max(71).regex(/^(?:[a-f0-9]{48}|[a-f0-9]{2}(?: [a-f0-9]{2}){23})(?![\s\S])/i) }).strict(),
  z.object({ reading: readingSchema }).strict(),
]);

export class RequestError extends Error {
  constructor(
    message: string,
    public status = 400,
    public issues?: { path: string; message: string }[],
    public code?: string,
  ) { super(message); }
}
export async function parseBody<T extends z.ZodTypeAny>(request: Request, schema: T, allowEmpty = false): Promise<z.output<T>> {
  const text = await request.text();
  if (text.length > 600_000) throw new RequestError("request too large", 413);
  let value: unknown;
  try { value = !text && allowEmpty ? {} : JSON.parse(text); }
  catch { throw new RequestError("invalid json"); }
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
    throw new RequestError("invalid request: " + parsed.error.issues[0].message, 400, issues);
  }
  return parsed.data;
}
export function requestError(error: unknown): Response {
  if (error instanceof RequestError) {
    return Response.json(
      { ok: false, error: error.message, ...(error.issues ? { issues: error.issues } : {}), ...(error.code ? { code: error.code } : {}) },
      { status: error.status, headers: { "Cache-Control": "no-store" } },
    );
  }
  return Response.json({ ok: false, error: error instanceof Error ? error.message : "invalid request" }, { status: 400, headers: { "Cache-Control": "no-store" } });
}
