/**
 * Isolated browser fixture for the schemes, market and ledger screens.
 * No Next build, no server and no real gateway: every /api/schemes and
 * /api/market response is produced in the page by the mocked fetch below.
 * The mock reuses the shipped scheme engine (matchSchemes) and the shipped
 * ledger builder, so the fixture cannot invent verdicts the engine would not.
 */
import * as esbuild from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const out = process.argv[2];
if (!out) throw new Error("Usage: node src/components/farmer/services-check.mjs <approved-temporary-directory>");
await mkdir(out, { recursive: true });

const entry = `
import React from "react";
import { createRoot } from "react-dom/client";
import { SchemesView } from "./src/components/farmer/SchemesView";
import { MarketView } from "./src/components/farmer/MarketView";
import { MoreView } from "./src/components/farmer/MoreView";
import { SCHEMES, SNAPSHOT_DATE, SCHEME_DISCLAIMER, SCHEME_GAPS } from "./src/lib/schemes/data";
import { SCHEME_QUESTIONS } from "./src/lib/schemes/questions";
import { matchSchemes } from "./src/lib/schemes/match";
import { MSP_ROWS, MANDI_STATUS, MARKET_SNAPSHOT_DATE, MARKET_DISCLAIMER } from "./src/lib/market/data";
import { buildSeasonLedger } from "./src/lib/market/ledger";
import { t } from "./src/lib/i18n";

const soil = { sampledOn: "2026-01-01", pH: 7.4, ec: 0.31, organicCarbon: 0.62, nitrogen: 240, phosphorus: 18, potassium: 130, sulphur: 9, zinc: 0.72, iron: 4.5, copper: 0.4, manganese: 2.2, boron: 0.3 };
const plots = [
  { id: "plot-a", poleId: "pole-1", name: "North field · A very long field name for a narrow screen", farmer: "Demo farmer", village: "Demo village", crop: "wheat", variety: "HD-3086", areaHa: 0.02, sowingDate: "2026-11-01", growthStage: "mid", soilType: "Loam", irrigationSource: "Canal", soilCard: soil, ndvi: 0.64, rootZoneMm: 600, tawMm: 100, storedMm: 10, probeFraction: null, language: "en" },
  { id: "plot-b", poleId: "pole-2", name: "South field", farmer: "Demo farmer", village: "Demo village", crop: "paddy", variety: "Pusa 1121", areaHa: 0.4, sowingDate: "2026-06-20", growthStage: "mid", soilType: "Clay", irrigationSource: "Canal", soilCard: soil, ndvi: 0.7, rootZoneMm: 600, tawMm: 140, storedMm: 92, probeFraction: null, language: "en" },
];
const profile = { state: "J&K", district: "Jammu", landHa: 0.02, crops: ["wheat"], irrigated: true, hasSoilCard: true };
const seasons = [
  { id: "season-1", plotId: "plot-a", crop: "wheat", variety: "HD-3086", sowingDate: "2025-11-01", harvestDate: "2026-04-15", yieldTHa: 3.2, notes: [] },
];
const ledgerA = buildSeasonLedger({ plot: plots[0], seasons, waterTotals: { litres: 1200, count: 4 }, rainfallMm: 18.5, rainfallWindow: "7-day seeded demo window" });
const ledgerB = buildSeasonLedger({ plot: plots[1], seasons: [], rainfallMm: null, rainfallWindow: "no window" });

const fixtures = {
  schemes: { ok: true, schemes: SCHEMES, questions: SCHEME_QUESTIONS, snapshotDate: SNAPSHOT_DATE, disclaimer: SCHEME_DISCLAIMER, gaps: SCHEME_GAPS },
  market: { ok: true, snapshotDate: MARKET_SNAPSHOT_DATE, msp: MSP_ROWS, mandi: MANDI_STATUS, disclaimer: MARKET_DISCLAIMER },
  ledgers: { "plot-a": ledgerA, "plot-b": ledgerB },
  match: matchSchemes,
  profile,
  posts: [],
};

const labelKeys = [
  "action.retry",
  "error.invalidJson",
  "error.network",
  "error.notFound",
  "error.rejected",
  "market.carbonNone",
  "market.demoYear",
  "market.inputCostNone",
  "market.mandiUnavailable",
  "market.notCurrent",
  "market.revenueNone",
  "market.title",
  "market.water",
  "scheme.back",
  "scheme.disclaimer",
  "scheme.gates",
  "scheme.loading",
  "scheme.readOnlyFact",
  "scheme.staleRow",
  "scheme.title",
  "scheme.verdict.check",
  "services.doiDraft",
  "services.ledger",
  "services.market",
  "services.schemes",
];
fixtures.labels = {};
for (const lang of ["en", "hi", "doi"]) {
  fixtures.labels[lang] = Object.fromEntries(labelKeys.map((key) => [key, t(lang, key)]));
}
window.__fixtures = fixtures;

function Harness() {
  const lang = new URLSearchParams(location.search).get("lang") || "en";
  const initial = ["schemes", "market", "more"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "schemes";
  const [route, setRoute] = React.useState(initial);
  const [which, setWhich] = React.useState(0);
  const [answers, setAnswers] = React.useState({});
  const plot = plots[which];
  const pole = { id: plot.poleId, nodeId: which + 1, plotId: plot.id, mode: "simulated" };
  const snapshot = {
    now: Date.now(),
    plots,
    poles: plots.map((entry, index) => ({ id: entry.poleId, nodeId: index + 1, plotId: entry.id, mode: "simulated" })),
    latest: {},
    decisions: [],
    commands: [],
    diagnoses: [],
    alerts: [],
    spray: [],
    seasons,
    weather: { daily: [], hourly: [] },
  };
  const nav = (next) => { location.hash = next; setRoute(next); };
  const bar = { display: "flex", flexWrap: "wrap", gap: 8, padding: 8, borderBottom: "1px solid #d8d2c4", background: "#f5f2ea" };
  const btn = { minHeight: 36, padding: "0 10px", border: "1px solid #b9b2a2", borderRadius: 6, background: "#fff", font: "inherit", cursor: "pointer" };
  return React.createElement(React.Fragment, null,
    React.createElement("div", { style: bar, "data-fixture-bar": "1" },
      React.createElement("button", { style: btn, onClick: () => setWhich(0), "data-field": "plot-a" }, "Field A"),
      React.createElement("button", { style: btn, onClick: () => setWhich(1), "data-field": "plot-b" }, "Field B"),
      React.createElement("button", { style: btn, onClick: () => nav("schemes"), "data-route": "schemes" }, "Schemes"),
      React.createElement("button", { style: btn, onClick: () => nav("market"), "data-route": "market" }, "Market"),
      React.createElement("button", { style: btn, onClick: () => nav("more"), "data-route": "more" }, "More"),
    ),
    route === "more"
      ? React.createElement(MoreView, { key: plot.id, lang, plot, pole, snapshot, onNavigate: () => {}, onOpenLanguage: () => {} })
      : route === "schemes"
        ? React.createElement(SchemesView, {
            key: plot.id,
            lang,
            plot,
            answers: answers[plot.id] || {},
            onAnswers: (id, next) => setAnswers((prev) => ({ ...prev, [id]: next })),
            onBack: () => {},
          })
        : React.createElement(MarketView, { key: plot.id, lang, plot, onBack: () => {} }),
  );
}

createRoot(document.getElementById("root")).render(React.createElement(Harness));
`;

const result = await esbuild.build({
  stdin: { contents: entry, resolveDir: root, loader: "tsx" },
  bundle: true,
  write: false,
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "farmer-services-fixture",
      setup(build) {
        build.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "fixture-next" }));
        build.onLoad({ filter: /.*/, namespace: "fixture-next" }, () => ({
          contents: `import React from 'react';export default function Link({href,children,...props}){return React.createElement('a',{...props,href},children)}`,
          loader: "js",
          resolveDir: root,
        }));
        build.onResolve({ filter: /^@\// }, (args) => ({ path: args.path, namespace: "fixture-alias" }));
        build.onLoad({ filter: /.*/, namespace: "fixture-alias" }, async (args) => {
          const base = path.join(root, "src", args.path.slice(2));
          for (const [suffix, loader] of [[".ts", "ts"], [".tsx", "tsx"], ["/index.ts", "ts"]]) {
            try {
              return { contents: await readFile(base + suffix, "utf8"), loader, resolveDir: path.dirname(base + suffix) };
            } catch {
              /* Try the next supported source suffix. */
            }
          }
          throw new Error(`Unresolved fixture import: ${args.path}`);
        });
      },
    },
  ],
});

const css = await postcss([tailwind({ base: root })]).process(await readFile("app/globals.css", "utf8"), {
  from: path.join(root, "app/globals.css"),
});

const bootstrap = `
const qs = new URLSearchParams(location.search);
const fail = qs.get("fail");
const json = (data, status) => ({ ok: (status||200) < 400, status: status||200, json: async () => data });
const failure = () => {
  if (fail === "400") return json({ ok: false }, 400);
  if (fail === "404") return json({ ok: false }, 404);
  if (fail === "500") return json({ ok: false }, 500);
  return null;
};
window.fetch = async (url, init) => {
  const f = window.__fixtures;
  const u = new URL(url, "http://fixture");
  const method = ((init && init.method) || "GET").toUpperCase();
  if (u.pathname === "/api/schemes") {
    if (method === "POST") {
      const body = JSON.parse(init.body);
      f.posts.push(body);
      if (fail === "post") return json({ ok: false }, 500);
      return json({ ok: true, profile: f.profile, matches: f.match(f.profile, body.answers || {}) });
    }
    const stopped = failure();
    if (stopped) return stopped;
    if (qs.get("bad") === "get") return json({ ok: true, schemes: [{ id: 1 }] });
    const data = { ...f.schemes };
    if (qs.get("stale") === "1") data.snapshotDate = "2025-01-01";
    if (qs.get("stale") === "1") data.schemes = data.schemes.map((s) => ({ ...s, fetchedOn: "2025-01-01", stale: true }));
    if (qs.get("defer") === "1" && !f.deferred) {
      f.deferred = true;
      return await new Promise((resolve) => { window.__release = () => resolve(json(data)); });
    }
    return json(data);
  }
  if (u.pathname === "/api/market") {
    const stopped = failure();
    if (stopped) return stopped;
    const plotId = u.searchParams.get("plotId") || "plot-a";
    const data = { ...f.market, ledger: f.ledgers[plotId] };
    if (qs.get("stale") === "1") data.snapshotDate = "2025-01-01";
    return json(data);
  }
  throw new Error("Unexpected fixture fetch " + url);
};
`;

await writeFile(
  path.join(out, "services.html"),
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css.css}</style></head><body><div id="root"></div><script>${bootstrap}</script><script>${result.outputFiles[0].text.replaceAll("</script", "<\\/script")}</script></body></html>`,
);
console.log(path.join(out, "services.html"));
