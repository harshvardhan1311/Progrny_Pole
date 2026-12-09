/** Real SQLite test harness; never opens the presenter's .data database. */
import { mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { vi } from "vitest";

// Vite 5 predates node:sqlite. This loads the real builtin, not a fake database.
vi.mock("node:sqlite", async () => {
  const { createRequire } = await import("node:module");
  return createRequire(import.meta.url)("node:sqlite");
});

export async function tempStore(prefix: string) {
  const root = process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "Temp", "opencode") : tmpdir();
  const directory = mkdtempSync(path.join(root, `bhumesh-${prefix}-`));
  const previous = process.env.BHUMESH_DB;
  process.env.BHUMESH_DB = path.join(directory, "test.db");
  const store = await import("../store");
  return {
    store,
    dispose() {
      const globals = globalThis as typeof globalThis & { __bhumeshDb?: { close(): void }; __bhumeshWeather?: unknown };
      globals.__bhumeshDb?.close();
      delete globals.__bhumeshDb;
      delete globals.__bhumeshWeather;
      if (previous === undefined) delete process.env.BHUMESH_DB;
      else process.env.BHUMESH_DB = previous;
      rmSync(directory, { recursive: true, force: true });
    },
  };
}
