import { beforeEach, expect, it, vi } from "vitest";
const post = vi.hoisted(() => vi.fn());
vi.mock("./useField", () => ({ postJson: post }));
import { persistDiagnosis, type SaveJob, type SaveState } from "./diagnosis-save";
beforeEach(() => post.mockReset());
const job = (): SaveJob => ({ id: "review-stable-id", dataUrl: "thumbnail", payload: { plotId: "plot-c" }, saved: false });
it("thumbnail failure never reports queued; retry retains stable ID", async () => {
  const j = job(); let state: SaveState | undefined;
  post.mockRejectedValueOnce(new Error("offline"));
  await persistDiagnosis(j, (s) => { state = s; });
  expect(state).toMatchObject({ uploaded: false, saved: false, busy: false });
  expect(post).toHaveBeenCalledTimes(1);
  post.mockResolvedValueOnce({ imageRef: "/api/shot/review-stable-id" }).mockResolvedValueOnce({ ok: true });
  await persistDiagnosis(j, (s) => { state = s; });
  expect(state).toMatchObject({ uploaded: true, saved: true });
  expect(post.mock.calls[2][1].id).toBe("review-stable-id");
});
it("diagnosis-save failure retains upload; retry does not re-upload or duplicate successful writes", async () => {
  const j = job(); let state: SaveState | undefined;
  post.mockResolvedValueOnce({ imageRef: "/api/shot/review-stable-id" }).mockRejectedValueOnce(new Error("database unavailable"));
  await persistDiagnosis(j, (s) => { state = s; });
  expect(state).toMatchObject({ uploaded: true, saved: false });
  post.mockResolvedValueOnce({ ok: true });
  await persistDiagnosis(j, (s) => { state = s; });
  await persistDiagnosis(j, (s) => { state = s; });
  expect(post).toHaveBeenCalledTimes(3);
  expect(state).toMatchObject({ uploaded: true, saved: true });
});
