import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const configured = process.env.CLOUDFLARE_WORKER_URL;
assert.ok(configured, "Set CLOUDFLARE_WORKER_URL through the workflow_dispatch input.");
const base = new URL(configured);
assert.equal(base.protocol, "https:", "Cloudflare browser smoke requires HTTPS.");
assert.equal(base.username, "");
assert.equal(base.password, "");
assert.equal(base.search, "");
assert.equal(base.hash, "");

const password = process.env.CLOUDFLARE_LOADER_PASSWORD || "";
const manifest = JSON.parse(await readFile(new URL("../CDN_INTEGRITY.json", import.meta.url), "utf8"));
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const pageErrors = [];
  const assetResponses = new Map();
  const sriErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error" && /integrity|digest|cross-origin/i.test(message.text())) {
      sriErrors.push(message.text());
    }
  });
  page.on("response", response => {
    for (const asset of manifest.assets) {
      if (response.url().startsWith(asset.url)) assetResponses.set(asset.url, response.status());
    }
  });

  await page.goto(new URL("/panel", base).href, { waitUntil: "domcontentloaded", timeout: 30000 });
  const loaderForm = page.locator('form[action="/loader-unlock"]');
  await loaderForm.waitFor({ state: "visible", timeout: 15000 });

  if (password) {
    await loaderForm.locator('input[name="password"]').fill(password);
    await loaderForm.locator("button").click();
    await page.waitForURL(new URL("/panel", base).href, { timeout: 30000 });
    assert.equal(await page.locator('form[action="/loader-unlock"]').count(), 0, "Loader login did not unlock the panel");
    await page.waitForLoadState("domcontentloaded", { timeout: 30000 });
    await page.waitForTimeout(3000);
    for (const asset of manifest.assets) {
      const status = assetResponses.get(asset.url);
      assert.equal(status, 200, `UI dependency failed to load: ${asset.url} (HTTP ${status ?? "not requested"})`);
    }
    assert.equal(sriErrors.length, 0, `Browser reported an SRI/CORS error: ${sriErrors.join(" | ")}`);
  } else {
    console.log("CLOUDFLARE_LOADER_PASSWORD is not configured; dashboard asset checks skipped, Loader lock was verified.");
  }

  assert.equal(pageErrors.length, 0, `Browser JavaScript errors: ${pageErrors.join(" | ")}`);
  console.log(`Browser smoke test passed for ${base.host}; Loader gate rendered successfully.`);
} finally {
  await browser.close();
}
