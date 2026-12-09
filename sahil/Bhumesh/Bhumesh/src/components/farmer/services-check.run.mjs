/**
 * Browser checks for the schemes / market / ledger fixture.
 * Usage: node src/components/farmer/services-check.run.mjs <fixture.html> <playwright-package-dir>
 * Everything runs against the local fixture file: no server, no real gateway.
 */
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import path from "node:path";

const fixture = process.argv[2];
const playwrightDir = process.argv[3];
if (!fixture || !playwrightDir) {
  throw new Error("Usage: node services-check.run.mjs <fixture.html> <playwright-package-dir>");
}
const require = createRequire(import.meta.url);
const { chromium } = require(playwrightDir);

const base = pathToFileURL(path.resolve(fixture)).href;
const LAYOUTS = [360, 1024, 1280];
const LANGS = ["en", "hi", "doi"];
const results = [];
const problems = [];

function record(name, detail) {
  results.push({ name, ...detail });
}

function check(name, condition, detail) {
  record(name, { ok: Boolean(condition), ...detail });
  if (!condition) problems.push(`${name}: ${JSON.stringify(detail)}`);
}

const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();
const consoleErrors = [];
page.on("pageerror", (error) => consoleErrors.push(`pageerror: ${error.message}`));
page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(`console: ${message.text()}`);
});

let openCount = 0;
async function open(query, hash) {
  openCount += 1;
  await page.goto(`${base}?${query}&n=${openCount}#${hash}`);
  await page.waitForFunction(() => window.__fixtures && document.body.innerText.trim().length > 20);
  // Let the mocked GET resolve and the screens settle.
  await page.waitForTimeout(120);
}

async function labels(lang) {
  return page.evaluate((code) => window.__fixtures.labels[code], lang);
}

async function bodyText() {
  return page.evaluate(() => document.body.innerText);
}

async function overflow() {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
}

async function smallTags() {
  return page.evaluate(() =>
    [...document.querySelectorAll("span")]
      .filter((node) => /inline-flex/.test(node.className) && node.className.includes("rounded border"))
      .map((node) => ({ text: node.textContent.slice(0, 40), size: parseFloat(getComputedStyle(node).fontSize) }))
      .filter((tag) => tag.size < 12),
  );
}

for (const lang of LANGS) {
  for (const width of LAYOUTS) {
    await page.setViewportSize({ width, height: 900 });

    await open(`lang=${lang}`, "schemes");
    const schemeLabels = await labels(lang);
    const schemeText = await bodyText();
    const schemeBox = await overflow();
    check(`schemes ${lang} ${width}px no horizontal scroll`, schemeBox.scrollWidth <= schemeBox.clientWidth + 1, schemeBox);
    check(`schemes ${lang} ${width}px verdict copy`, schemeText.includes(schemeLabels["scheme.verdict.check"]), {
      expected: schemeLabels["scheme.verdict.check"],
    });
    check(`schemes ${lang} ${width}px disclaimer`, schemeText.includes(schemeLabels["scheme.disclaimer"]), {});
    check(`schemes ${lang} ${width}px source date`, /\d{4}/.test(schemeText) && schemeText.includes("2026"), {});
    const schemeTags = await smallTags();
    check(`schemes ${lang} ${width}px tags >= 12px`, schemeTags.length === 0, { small: schemeTags });
    if (lang === "doi") {
      check(`schemes doi ${width}px draft disclosure`, schemeText.includes(schemeLabels["services.doiDraft"]), {});
    }

    await open(`lang=${lang}`, "market");
    const marketLabels = await labels(lang);
    const marketText = await bodyText();
    const marketBox = await overflow();
    check(`market ${lang} ${width}px no horizontal scroll`, marketBox.scrollWidth <= marketBox.clientWidth + 1, marketBox);
    check(`market ${lang} ${width}px demo crop year`, marketText.includes(marketLabels["market.demoYear"]), {});
    check(`market ${lang} ${width}px not-current copy`, marketText.includes(marketLabels["market.notCurrent"]), {});
    check(`market ${lang} ${width}px never "current market price"`, !/current market price/i.test(marketText), {});
    check(`market ${lang} ${width}px mandi unavailable`, marketText.includes(marketLabels["market.mandiUnavailable"]), {});
    check(`market ${lang} ${width}px agmarknet link`, (await page.locator('a[href*="agmarknet.gov.in"]').count()) >= 1, {});
    const mandiIndex = marketText.indexOf(marketLabels["market.mandiUnavailable"]);
    const mandiSlice = mandiIndex >= 0 ? marketText.slice(mandiIndex, mandiIndex + 600) : "";
    check(`market ${lang} ${width}px no invented mandi price`, !mandiSlice.includes("₹"), { slice: mandiSlice.slice(0, 120) });
    const marketTags = await smallTags();
    check(`market ${lang} ${width}px tags >= 12px`, marketTags.length === 0, { small: marketTags });
  }
}

// Ledger: nullable fields never become zero, and the sections stay separate.
await page.setViewportSize({ width: 360, height: 900 });
await open("lang=en", "market");
await page.getByRole("button", { name: "Season ledger", exact: true }).click();
await page.waitForTimeout(150);
const ledgerA = await bodyText();
const ledgerLabels = await labels("en");
check("ledger A shows MSP arithmetic", ledgerA.includes("₹1,654"), { sample: ledgerA.slice(0, 200) });
check("ledger A shows recorded water", /1,200 L/.test(ledgerA), {});
check("ledger A shows seeded rainfall window", /7-day seeded demo window/.test(ledgerA), {});

await page.getByRole("button", { name: "Field B", exact: true }).click();
await page.waitForTimeout(250);
await page.getByRole("button", { name: "Season ledger", exact: true }).click();
await page.waitForTimeout(150);
const ledgerB = await bodyText();
check("ledger B null revenue is not recorded", ledgerB.includes(ledgerLabels["market.revenueNone"]), {});
check("ledger B null input cost is not recorded", ledgerB.includes(ledgerLabels["market.inputCostNone"]), {});
check("ledger B carbon is not estimated", ledgerB.includes(ledgerLabels["market.carbonNone"]), {});
check("ledger never shows a zero rupee figure", !/₹0(?!\d)/.test(ledgerB), { sample: ledgerB.slice(0, 200) });

// Error and stale states.
await open("fail=400&lang=hi", "schemes");
const errorLabels = await labels("hi");
const errorText = await bodyText();
check("schemes 400 shows translated failure", errorText.includes(errorLabels["error.rejected"]), { sample: errorText.slice(0, 160) });
check("schemes 400 offers retry", errorText.includes(errorLabels["action.retry"]), {});

await open("fail=404&lang=hi", "schemes");
check("schemes 404 shows not-found copy", (await bodyText()).includes(errorLabels["error.notFound"]), {});

await open("fail=500&lang=hi", "schemes");
check("schemes 500 shows network copy", (await bodyText()).includes(errorLabels["error.network"]), {});

await open("bad=get&lang=hi", "schemes");
check("schemes malformed payload shows invalid-json", (await bodyText()).includes(errorLabels["error.invalidJson"]), {});

await open("stale=1&lang=en", "schemes");
const staleLabels = await labels("en");
check("stale snapshot is marked", (await bodyText()).includes(staleLabels["scheme.staleRow"]), {});

await open("fail=404&lang=doi", "market");
const marketErrorLabels = await labels("doi");
check("market 404 shows translated not-found", (await bodyText()).includes(marketErrorLabels["error.notFound"]), {});
check("market 404 offers retry", (await bodyText()).includes(marketErrorLabels["action.retry"]), {});

// Field switch: answers and matches must never leak across fields.
await page.setViewportSize({ width: 1280, height: 900 });
await open("lang=en", "schemes");
const openButtons = page.getByRole("button", { name: /^Open/i });
await openButtons.first().click();
await page.waitForSelector('input[type="radio"]');
const firstName = await page.evaluate(() => document.querySelector('input[type="radio"]').name);
await page.locator(`input[name="${firstName}"]`).first().check();
await page.waitForFunction(() => window.__fixtures.posts.length >= 2);
await page.waitForTimeout(150);
const checkedA = await page.evaluate(() => document.querySelectorAll('input[type="radio"]:checked').length);
check("field A keeps its answer", checkedA === 1, { checkedA });

await page.getByRole("button", { name: "Field B", exact: true }).click();
await page.waitForFunction(() => window.__fixtures.posts.at(-1)?.plotId === "plot-b");
await page.waitForTimeout(150);
const listB = await bodyText();
check("field B list loads", listB.length > 120 && !/North field/.test(listB), { sample: listB.slice(0, 120) });
await page.getByRole("button", { name: /^Open/i }).first().click();
await page.waitForSelector('input[type="radio"]');
const checkedB = await page.evaluate(() => document.querySelectorAll('input[type="radio"]:checked').length);
check("field B shows no field A answer", checkedB === 0, { checkedB });

await page.getByRole("button", { name: "Field A", exact: true }).click();
await page.waitForFunction(() => window.__fixtures.posts.at(-1)?.plotId === "plot-a");
await page.waitForTimeout(150);
await page.getByRole("button", { name: /^Open/i }).first().click();
await page.waitForSelector('input[type="radio"]');
const restored = await page.evaluate(() => document.querySelectorAll('input[type="radio"]:checked').length);
check("field A answer is restored", restored === 1, { restored });

check("no console or page errors", consoleErrors.length === 0, { consoleErrors: consoleErrors.slice(0, 5) });

// More wiring: both services and the ledger open inside More, and Back returns.
await page.setViewportSize({ width: 360, height: 900 });
await open("lang=hi", "more");
const moreLabels = await labels("hi");
const moreText = await bodyText();
check(
  "More lists both services and the ledger",
  [moreLabels["services.schemes"], moreLabels["services.market"], moreLabels["services.ledger"]].every((label) => moreText.includes(label)),
  {},
);
check("More no longer says not built", !/not built/i.test(moreText), {});

const serviceButtons = page.locator("ul.divide-y > li > button");
await serviceButtons.nth(0).click();
await page.waitForFunction((title) => document.body.innerText.includes(title), moreLabels["scheme.title"]);
const openedSchemes = await bodyText();
check("schemes opens inside More", openedSchemes.includes(moreLabels["scheme.title"]), {});
check("schemes keeps a Back action", openedSchemes.includes(moreLabels["scheme.back"]), {});
await page.getByRole("button", { name: moreLabels["scheme.back"], exact: true }).click();
check("Back returns to the More list", (await bodyText()).includes(moreLabels["services.schemes"]), {});

await page.locator("ul.divide-y > li > button").nth(2).click();
await page.waitForFunction((label) => document.body.innerText.includes(label), moreLabels["market.water"]);
check("ledger opens on its own tab", (await bodyText()).includes(moreLabels["market.water"]), {});

// Visual artefacts for the report; not assertions.
const shots = path.dirname(path.resolve(fixture));
await page.setViewportSize({ width: 360, height: 900 });
await open("lang=hi", "schemes");
await page.screenshot({ path: path.join(shots, "schemes-360-hi.png"), fullPage: true });
await page.setViewportSize({ width: 1280, height: 900 });
await open("lang=en", "schemes");
await page.screenshot({ path: path.join(shots, "schemes-1280-en.png"), fullPage: true });
await page.setViewportSize({ width: 360, height: 900 });
await open("lang=doi", "market");
await page.screenshot({ path: path.join(shots, "market-360-doi.png"), fullPage: true });
await page.locator("button[aria-pressed]").nth(1).click();
await page.waitForTimeout(150);
await page.screenshot({ path: path.join(shots, "ledger-360-doi.png"), fullPage: true });

await browser.close();

const failed = results.filter((entry) => !entry.ok);
for (const entry of results) {
  console.log(`${entry.ok ? "ok  " : "FAIL"} ${entry.name}${entry.ok ? "" : ` ${JSON.stringify(entry).slice(0, 400)}`}`);
}
console.log(JSON.stringify({ total: results.length, failed: failed.length }, null, 2));
if (problems.length > 0) {
  console.error(`FAILED ${problems.length} check(s)`);
  process.exit(1);
}
console.log(`OK ${results.length} checks`);
