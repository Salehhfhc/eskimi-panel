import test from "node:test";
import vm from "node:vm";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import worker from "../worker.js";

test("Worker exports a fetch handler", () => {
  assert.equal(typeof worker.fetch, "function");
});

test("missing D1 binding fails closed with a controlled response", async () => {
  const response = await worker.fetch(new Request("https://example.test/"), {}, { waitUntil() {} });
  assert.equal(response.status, 500);
  assert.match(response.headers.get("content-type") || "", /text\/plain|text\/html|application\/json/i);
});

test("loader authentication uses a Cloudflare secret, never the legacy password", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /hr\s*=\s*["\x27]ESKIMI["\x27]/);
  assert.match(source, /env\.LOADER_PASSWORD/);
  assert.doesNotMatch(source, /searchParams\.get\(["\x27]password/);
  assert.match(source, /LOADER_PASSWORD.*minimum 16 characters/);
  assert.match(source, /async function Yn\(t,e,env\)/);
});

test("loader secret protects panel and validates a session cookie", async () => {
  const env = { DB: {}, LOADER_PASSWORD: "test-loader-password-2026" };
  const ctx = { waitUntil() {} };
  const missingSecret = await worker.fetch(new Request("https://example.test/panel"), { DB: {} }, ctx);
  assert.equal(missingSecret.status, 503);

  const locked = await worker.fetch(new Request("https://example.test/panel"), env, ctx);
  assert.equal(locked.status, 200);
  assert.match(await locked.text(), /loader-unlock/);

  const lockedApi = await worker.fetch(new Request("https://example.test/api/private"), env, ctx);
  assert.equal(lockedApi.status, 401);

  const form = new FormData();
  form.set("password", env.LOADER_PASSWORD);
  const login = await worker.fetch(new Request("https://example.test/loader-unlock", {
    method: "POST",
    body: form
  }), env, ctx);
  assert.equal(login.status, 302);
  const cookie = login.headers.get("set-cookie");
  assert.match(cookie || "", /^eskimi_loader=/);

  const unlocked = await worker.fetch(new Request("https://example.test/panel", {
    headers: { Cookie: cookie.split(";")[0] }
  }), env, ctx);
  assert.notEqual(unlocked.status, 401);
  assert.notEqual(unlocked.status, 503);
});

test("auto-update and source download use the new worker.js filename", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /_worker\.js\?t=/);
  assert.match(source, /worker\.js\?t=/);
  assert.match(source, /eskimi-panel\/refs\/heads\/main\/worker\.js/);
});

test("asset mirror includes all runtime directories and stages changed files safely", async () => {
  const workflow = await readFile(new URL("../.github/workflows/mirror-eskimi-assets.yml", import.meta.url), "utf8");
  assert.match(workflow, /for dir in proxy proxy_vip vip-list; do/);
  assert.doesNotMatch(workflow, /files="[^"]*vip-list/);
  assert.match(workflow, /git add -A --/);
});


test("feature-parity guard: core ZEUS-class panel capabilities remain present", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const requiredCapabilities = [
    "max_connections", "ip_limit", "limit_req", "auto_reset_vol_days",
    "auto_reset_req_days", "start_on_first_connect", "first_connection_time",
    "auto_rotate_ip", "auto_rotate_user_proxy", "proxy_vip", "dial_mode",
    "advanced_frag", "cipher_suites", "tls_mask", "ech", "fingerprint",
    "telegram-proxy", "ZEUS_XHTTP_DO", "update-placement",
    "Subscription-Userinfo", "manifest.json", "serviceWorker.register",
    "grayscale-active", "api/settings/bulk", "api/public-proxies"
  ];
  for (const capability of requiredCapabilities) {
    assert.ok(source.includes(capability), `Missing panel capability marker: ${capability}`);
  }
});

test("private API handler keeps panel-session authorization before sensitive routes", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const authGuard = source.indexOf("if(!await je.verifyApiAuth(t,r)");
  const sensitiveRoute = source.indexOf('if(e.pathname==="/api/auto-update-setup"');
  assert.ok(authGuard >= 0, "API authorization guard must exist");
  assert.ok(sensitiveRoute > authGuard, "sensitive API routes must be declared after authorization guard");
  assert.match(source, /panel_session=.*HttpOnly; Secure; SameSite=Lax/);
});

test("configured IP rotation interval is deterministic within a time bucket and balanced across families", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const start = source.indexOf("function eskimiHash32(");
  const end = source.indexOf("async function Zt(", start);
  assert.ok(start >= 0 && end > start, "rotation helper must be present before the IP resolver");
  const helpers = source.slice(start, end);
  const { eskimiRotateIps } = vm.runInNewContext(`${helpers};({ eskimiRotateIps })`);
  const data = {
    ips: ["192.0.2.1", "192.0.2.2", "192.0.2.3", "192.0.2.4"],
    ipv6: ["2001:db8::1", "2001:db8::2", "2001:db8::3", "2001:db8::4"],
    domains: ["a.example", "b.example", "c.example", "d.example"]
  };
  const first = eskimiRotateIps(data, "mixed", 6, "alice", 100);
  const repeat = eskimiRotateIps(data, "mixed", 6, "alice", 100);
  assert.equal(JSON.stringify(first), JSON.stringify(repeat), "same user and interval must produce a stable list");
  assert.equal(new Set(first).size, 6, "selected endpoints must be unique");
  assert.equal(first.filter(x => x.startsWith("192.0.2.")).length, 2);
  assert.equal(first.filter(x => x.startsWith("2001:db8:")).length, 2);
  assert.equal(first.filter(x => x.endsWith(".example")).length, 2);
  assert.match(source, /Number\(t\.rotate_time\)/, "resolver must consume the configured interval");
});
