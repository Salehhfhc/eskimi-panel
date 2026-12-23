import assert from "node:assert/strict";
import { isIP } from "node:net";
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
assert.equal(base.port, "", "Worker URL must use the standard HTTPS port.");
assert.equal(base.pathname, "/", "Provide the Worker origin without a path.");
assert.equal(isIP(base.hostname), 0, "Use a DNS hostname, not a literal IP address");
assert.ok(!/^(?:localhost|.*\.(?:local|internal))$/i.test(base.hostname), "Local and internal hostnames are not allowed");
assert.ok(base.hostname.includes("."), "Use a fully qualified Worker hostname");
const allowedHost = (process.env.CLOUDFLARE_ALLOWED_HOST || "").trim().toLowerCase();
assert.ok(allowedHost, "Set CLOUDFLARE_ALLOWED_HOST to the exact approved Worker hostname.");
assert.equal(base.hostname.toLowerCase(), allowedHost, "Refusing to send the Loader password to an unapproved hostname.");

const password = process.env.CLOUDFLARE_LOADER_PASSWORD || "";
assert.ok(password.length >= 16, "Set the CLOUDFLARE_LOADER_PASSWORD GitHub Actions secret to run the authenticated browser smoke test.");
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
  assert.equal(new URL(page.url()).origin, base.origin, "Panel navigation must remain on the approved origin before sending the Loader password");
  const loaderForm = page.locator('form[action="/loader-unlock"]');
  await loaderForm.waitFor({ state: "visible", timeout: 15000 });

  if (password) {
    await loaderForm.locator('input[name="password"]').fill(password);
    await loaderForm.locator("button").click();
    await loaderForm.waitFor({ state: "detached", timeout: 30000 });
    assert.equal(new URL(page.url()).origin, base.origin, "Loader login must not redirect to another origin");
    assert.equal(await page.locator('form[action="/loader-unlock"]').count(), 0, "Loader login did not unlock the panel");
    await page.waitForLoadState("domcontentloaded", { timeout: 30000 });
    await page.waitForTimeout(3000);
    for (const asset of manifest.assets) {
      const status = assetResponses.get(asset.url);
      assert.equal(status, 200, `UI dependency failed to load: ${asset.url} (HTTP ${status ?? "not requested"})`);
    }
    assert.equal(sriErrors.length, 0, `Browser reported an SRI/CORS error: ${sriErrors.join(" | ")}`);
  }

  assert.equal(pageErrors.length, 0, `Browser JavaScript errors: ${pageErrors.join(" | ")}`);
  console.log(`Browser smoke test passed for ${base.host}; Loader gate rendered successfully.`);
} finally {
  await browser.close();
}
