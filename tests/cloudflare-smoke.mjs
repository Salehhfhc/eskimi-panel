import assert from "node:assert/strict";
import { isIP } from "node:net";

const configured = process.env.CLOUDFLARE_WORKER_URL;
assert.ok(configured, "Set CLOUDFLARE_WORKER_URL through the workflow_dispatch input.");
const base = new URL(configured);
assert.equal(base.protocol, "https:", "Cloudflare smoke tests require HTTPS.");
assert.equal(base.username, "", "Worker URL must not include credentials.");
assert.equal(base.password, "", "Worker URL must not include credentials.");
assert.equal(base.search, "", "Worker URL must not include query parameters.");
assert.equal(base.hash, "", "Worker URL must not include a fragment.");
assert.equal(base.port, "", "Worker URL must use the standard HTTPS port.");
assert.equal(base.pathname, "/", "Provide the Worker origin without a path.");

assert.equal(isIP(base.hostname), 0, "Use a DNS hostname, not a literal IP address");
assert.ok(!/^(?:localhost|.*\.(?:local|internal))$/i.test(base.hostname), "Local and internal hostnames are not allowed");
assert.ok(base.hostname.includes("."), "Use a fully qualified Worker hostname");
const allowedHost = (process.env.CLOUDFLARE_ALLOWED_HOST || "").trim().toLowerCase();
assert.ok(allowedHost, "Set CLOUDFLARE_ALLOWED_HOST to the exact approved Worker hostname.");
assert.equal(base.hostname.toLowerCase(), allowedHost, "Worker URL hostname must exactly match CLOUDFLARE_ALLOWED_HOST.");

const healthUrl = new URL("/_eskimi/health", base);
const health = await fetch(healthUrl, { redirect: "manual", signal: AbortSignal.timeout(15000) });
assert.equal(health.status, 200, `/_eskimi/health returned HTTP ${health.status}`);
assert.match(health.headers.get("content-type") || "", /application\/json/i);
const healthBody = await health.json();
assert.equal(healthBody.ok, true, "/_eskimi/health did not report ok=true");
assert.equal(healthBody.d1, "ok", "D1 query did not succeed");

const panelUrl = new URL("/panel", base);
const panel = await fetch(panelUrl, { redirect: "manual", signal: AbortSignal.timeout(15000) });
assert.equal(panel.status, 200, `/panel returned HTTP ${panel.status}; check D1 and LOADER_PASSWORD bindings`);
const panelHtml = await panel.text();
assert.ok(panelHtml.includes("loader-unlock"), "Unauthenticated /panel must render the Loader lock screen.");

console.log(`Cloudflare smoke test passed for ${base.host}: D1-backed health endpoint and Loader gate are responding.`);
