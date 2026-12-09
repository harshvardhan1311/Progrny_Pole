import fs from "node:fs";
import path from "node:path";

/**
 * Copy the ONNX Runtime WebAssembly binary into `public/ort/` so the browser
 * loads it from the same origin as the app. No CDN, no internet at the venue.
 */
const src = path.join(process.cwd(), "node_modules", "onnxruntime-web", "dist");
const dest = path.join(process.cwd(), "public", "ort");

if (!fs.existsSync(src)) {
  console.warn("[copy-ort] onnxruntime-web is not installed; skipping");
  process.exit(0);
}

fs.mkdirSync(dest, { recursive: true });

const files = ["ort-wasm-simd-threaded.wasm", "ort-wasm-simd-threaded.mjs"];
let copied = 0;
for (const file of files) {
  const from = path.join(src, file);
  if (!fs.existsSync(from)) {
    console.warn(`[copy-ort] missing ${file}`);
    continue;
  }
  fs.copyFileSync(from, path.join(dest, file));
  copied++;
}
console.log(`[copy-ort] ${copied} file(s) → public/ort`);
