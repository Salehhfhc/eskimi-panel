import test from "node:test";
import vm from "node:vm";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { webcrypto } from "node:crypto";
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

  const wrongForm = new FormData();
  wrongForm.set("password", "incorrect-password-2026");
  const wrongLogin = await worker.fetch(new Request("https://example.test/loader-unlock", { method: "POST", body: wrongForm }), env, ctx);
  assert.equal(wrongLogin.status, 401);

  const form = new FormData();
  form.set("password", env.LOADER_PASSWORD);
  const login = await worker.fetch(new Request("https://example.test/loader-unlock", {
    method: "POST",
    body: form
  }), env, ctx);
  assert.equal(login.status, 302);
  const cookie = login.headers.get("set-cookie");
  assert.match(cookie || "", /^eskimi_loader=\d+\.[a-f0-9]{32}\.[a-f0-9]{64};/);
  assert.match(cookie || "", /HttpOnly; Secure; SameSite=Lax; Max-Age=2592000/);

  const cookieValue = cookie.split(";")[0].split("=")[1];
  const tamperedValue = cookieValue.slice(0, -1) + (cookieValue.endsWith("0") ? "1" : "0");
  const tampered = await worker.fetch(new Request("https://example.test/panel", {
    headers: { Cookie: `eskimi_loader=${tamperedValue}` }
  }), env, ctx);
  assert.equal(tampered.status, 200);
  assert.match(await tampered.text(), /class="box"/, "tampered session signatures must be rejected and shown the lock screen");

  const unlocked = await worker.fetch(new Request("https://example.test/panel", {
    headers: { Cookie: cookie.split(";")[0] }
  }), env, ctx);
  assert.notEqual(unlocked.status, 401);
  assert.notEqual(unlocked.status, 503);
  assert.doesNotMatch(await unlocked.text(), /class="box"/, "a valid signed session must pass the loader gate");
});

test("auto-update and source download use the new worker.js filename", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /_worker\.js\?t=/);
  assert.match(source, /worker\.js\?t=/);
  assert.match(source, /eskimi-panel\/refs\/heads\/main\/worker\.js/);
});

test("asset mirror seeds runtime assets on main updates and validates source shapes", async () => {
  const workflow = await readFile(new URL("../.github/workflows/mirror-eskimi-assets.yml", import.meta.url), "utf8");
  assert.ok(workflow.includes("  push:\n    branches: [main]"));
  assert.ok(workflow.includes("vip-list ads.html"));
  assert.ok(workflow.includes("for file in ips.txt vip-list; do"));
  assert.ok(workflow.includes("for dir in proxy proxy_vip; do"));
  assert.ok(workflow.includes("Required runtime asset is empty: $file"));
  assert.ok(workflow.includes("node tests/asset-mirror-check.mjs"));
  const assetCheck = await readFile(new URL("./asset-mirror-check.mjs", import.meta.url), "utf8");
  assert.match(assetCheck, /JSON\.parse/);
  assert.match(assetCheck, /proxy_vip/);
  const ci = await readFile(new URL("../.github/workflows/worker-ci.yml", import.meta.url), "utf8");
  assert.ok(ci.includes("node /tmp/asset-mirror-check.mjs"));
  assert.ok(workflow.includes("git add -A --"));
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
  assert.match(source, /async verifyApiAuth\(t,e\).*eskimiVerifySignedSession/);
  assert.match(source, /panel_session=.*HttpOnly; Secure; SameSite=Lax/);
  assert.ok(source.includes('Max-Age="+$n'));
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


test("IP resolver applies the configured interval, keeps the current IP, and rotates on the next bucket", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const start = source.indexOf("function eskimiHash32(");
  const end = source.indexOf("async function ra(", start);
  assert.ok(start >= 0 && end > start, "rotation helper and resolver must be present");
  const resolverSource = source.slice(start, end);
  let now = 100 * 6 * 60 * 1000;
  const sandbox = {
    Date: { now: () => now },
    mo: () => ["legacy-random-selection"]
  };
  const { Zt } = vm.runInNewContext(`${resolverSource};({ Zt })`, sandbox);
  const data = {
    ips: ["192.0.2.1", "192.0.2.2", "192.0.2.3", "192.0.2.4"],
    ipv6: ["2001:db8::1", "2001:db8::2", "2001:db8::3", "2001:db8::4"],
    domains: ["a.example", "b.example", "c.example", "d.example"]
  };
  const user = {
    auto_rotate_ip: 1,
    dial_mode: 0,
    rotate_time: 6,
    ip_operator: "mixed",
    ip_count: 6,
    username: "alice"
  };
  const first = await Zt(user, "current.example", data);
  const sameBucket = await Zt(user, "current.example", data);
  assert.equal(JSON.stringify(first), JSON.stringify(sameBucket), "resolver output must remain stable within one interval");
  assert.equal(first[0], "current.example", "the current endpoint remains first for compatibility");
  now += 6 * 60 * 1000;
  const nextBucket = await Zt(user, "current.example", data);
  assert.notEqual(JSON.stringify(first.slice(1)), JSON.stringify(nextBucket.slice(1)), "the selected pool should change in the next interval");

  const legacy = await Zt({ ...user, rotate_time: 0 }, "current.example", data);
  assert.equal(JSON.stringify(legacy), JSON.stringify(["current.example", "legacy-random-selection"]), "zero interval preserves legacy random selection");
});


test("loader sessions use signed, random, expiring HMAC tokens", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const start = source.indexOf("async function Zr(");
  const end = source.indexOf("function Kn(", start);
  assert.ok(start >= 0 && end > start, "session signing and verification helpers must exist");
  const helpers = source.slice(start, end);
  const secret = "test-loader-password-2026";
  const { Zr, eskimiVerifySignedSession } = vm.runInNewContext(`${helpers};({ Zr, eskimiVerifySignedSession })`, {
    crypto: webcrypto,
    Ne: new TextEncoder(),
    $n: 2592e3,
    Date,
    Uint8Array,
    Number,
    Array,
    Math
  });
  const token = await Zr(secret);
  assert.match(token, /^\d+\.[a-f0-9]{32}\.[a-f0-9]{64}$/);
  assert.notEqual(await Zr(secret), token, "each login must issue a fresh random session token");
  assert.equal(await eskimiVerifySignedSession(token, secret), true);
  const tamperedToken = token.slice(0, -1) + (token.endsWith("0") ? "1" : "0");
  assert.equal(await eskimiVerifySignedSession(tamperedToken, secret), false, "modified signatures must be rejected");
  assert.equal(await eskimiVerifySignedSession(token, "different-loader-password"), false);
  const storedPanelPasswordHash = "a".repeat(64);
  const panelSession = await Zr(storedPanelPasswordHash);
  assert.equal(await eskimiVerifySignedSession(panelSession, storedPanelPasswordHash), true);
  assert.equal(await eskimiVerifySignedSession(storedPanelPasswordHash, storedPanelPasswordHash), false, "legacy raw password-hash cookies must no longer authenticate");

  const [expiry, nonce] = token.split(".");
  const expiredPayload = `${Math.floor(Date.now() / 1000) - 1}.${nonce}`;
  const key = await webcrypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await webcrypto.subtle.sign("HMAC", key, new TextEncoder().encode(expiredPayload));
  const signatureHex = Array.from(new Uint8Array(signature)).map(x => x.toString(16).padStart(2, "0")).join("");
  assert.equal(await eskimiVerifySignedSession(`${expiredPayload}.${signatureHex}`, secret), false, "expired but correctly signed sessions must be rejected");
  assert.ok(Number(expiry) > Math.floor(Date.now() / 1000));
});


test("panel HTML rendering escapes untrusted database and upstream values", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const start = source.indexOf("function eskimiEscapeHtml(");
  const end = source.indexOf("function getFlagEmoji(", start);
  assert.ok(start >= 0 && end > start, "HTML escape helper must exist before UI renderers");
  const { eskimiEscapeHtml } = vm.runInNewContext(source.slice(start, end) + ";({ eskimiEscapeHtml })");
  assert.equal(
    eskimiEscapeHtml(`<img src=x onerror="alert(1)"> & 'quoted'`),
    "&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#39;quoted&#39;"
  );

  const tableStart = source.indexOf("tbody.innerHTML = users.map(user => {");
  const tableEnd = source.indexOf("}).join('');", tableStart);
  assert.ok(tableStart >= 0 && tableEnd > tableStart);
  const tableRenderer = source.slice(tableStart, tableEnd);
  assert.match(tableRenderer, /const safeUsernameHtml = eskimiEscapeHtml\(user\.username\)/);
  assert.doesNotMatch(tableRenderer, /\+\s*user\.username\s*\+/);

  for (const sink of [
    "eskimiEscapeHtml(version)",
    "eskimiEscapeHtml(errorText)",
    "eskimiEscapeHtml(iata)",
    "eskimiEscapeHtml(targetCountry)",
    "eskimiEscapeHtml(targetProxy)",
    "eskimiEscapeHtml(err.message ||",
    "eskimiEscapeHtml(reg.id)",
    "eskimiEscapeHtml(reg.emoji)",
    "eskimiEscapeHtml(reg.country)",
    "eskimiEscapeHtml(reg.location)"
  ]) {
    assert.ok(source.includes(sink), `Missing HTML escaping at sink: ${sink}`);
  }
});


test("admin panel password setup and change enforce a 12-character minimum", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  assert.ok(source.includes("l.length<12"));
  assert.ok(source.includes("d.length<12"));
  assert.ok(source.includes("newPwd.length < 12"));
  assert.equal((source.match(/minlength="12"/g) || []).length, 2);
});


test("Cloudflare API tokens are encrypted at rest and legacy plaintext is migrated", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const start = source.indexOf("function cfTokenBytesToBase64(");
  const end = source.indexOf("const je={", start);
  assert.ok(start >= 0 && end > start, "Cloudflare token encryption helpers must exist");
  const sandbox = {
    crypto: webcrypto,
    Ne: new TextEncoder(),
    TextEncoder,
    TextDecoder,
    atob,
    btoa
  };
  const helpers = vm.runInNewContext(
    source.slice(start, end) + ";({ encryptCloudflareToken, decryptCloudflareToken, getCloudflareToken, saveCloudflareToken })",
    sandbox
  );

  function createDb(seed = {}) {
    const values = new Map(Object.entries(seed));
    const db = {
      prepare(sql) {
        return {
          sql,
          bind(...args) { return { sql, args }; },
          async first() {
            const match = sql.match(/key = '([^']+)'/);
            return match && values.has(match[1]) ? { value: values.get(match[1]) } : null;
          },
          async run() {
            const remove = sql.match(/DELETE FROM settings WHERE key = '([^']+)'/);
            if (remove) values.delete(remove[1]);
            return {};
          }
        };
      },
      async batch(statements) {
        for (const statement of statements) {
          const insert = statement.sql.match(/INSERT OR REPLACE INTO settings \(key, value\) VALUES \('([^']+)'/);
          const remove = statement.sql.match(/DELETE FROM settings WHERE key = '([^']+)'/);
          if (insert) values.set(insert[1], statement.args[0]);
          if (remove) values.delete(remove[1]);
        }
        return [];
      }
    };
    return { db, values };
  }

  const secret = "a-long-loader-password-for-token-encryption";
  const token = "cf_test_token_value_123";
  const fresh = createDb();
  const env = { DB: fresh.db, LOADER_PASSWORD: secret };
  await helpers.saveCloudflareToken(env, token);
  assert.equal(fresh.values.has("cf_token"), false, "plaintext token must never remain in D1");
  assert.ok(fresh.values.has("cf_token_enc"), "encrypted token must be stored");
  const encrypted = fresh.values.get("cf_token_enc");
  assert.match(encrypted, /^v1\./);
  assert.equal(await helpers.getCloudflareToken(env), token);
  assert.notEqual(await helpers.encryptCloudflareToken(env, token), encrypted, "AES-GCM must use a fresh IV");
  await assert.rejects(helpers.encryptCloudflareToken({ ...env, CF_TOKEN_ENCRYPTION_KEY: "too-short" }, token));
  await assert.rejects(
    helpers.decryptCloudflareToken({ ...env, LOADER_PASSWORD: "a-different-encryption-secret" }, encrypted)
  );
  const tampered = encrypted.slice(0, -1) + (encrypted.endsWith("A") ? "B" : "A");
  await assert.rejects(helpers.decryptCloudflareToken(env, tampered));

  const legacy = createDb({ cf_token: token });
  assert.equal(await helpers.getCloudflareToken({ DB: legacy.db, LOADER_PASSWORD: secret }), token);
  assert.equal(legacy.values.has("cf_token"), false, "legacy plaintext token must be deleted after migration");
  assert.ok(legacy.values.has("cf_token_enc"));
  const both = createDb({ cf_token: token, cf_token_enc: encrypted });
  assert.equal(await helpers.getCloudflareToken({ DB: both.db, LOADER_PASSWORD: secret }), token);
  assert.equal(both.values.has("cf_token"), false, "encrypted data must also clean up any duplicate legacy plaintext");

  const stableDb = createDb();
  const stableKey = "a-stable-independent-encryption-key-32";
  const stableEnv = { DB: stableDb.db, LOADER_PASSWORD: secret, CF_TOKEN_ENCRYPTION_KEY: stableKey };
  await helpers.saveCloudflareToken(stableEnv, token);
  assert.equal(
    await helpers.getCloudflareToken({ ...stableEnv, LOADER_PASSWORD: "rotated-loader-password" }),
    token,
    "a dedicated encryption key must survive loader password rotation"
  );
  await assert.rejects(
    helpers.getCloudflareToken({ ...stableEnv, CF_TOKEN_ENCRYPTION_KEY: "wrong-independent-key" })
  );

  const runtime = createDb({ cf_token: "legacy", cf_token_enc: "old" });
  const runtimeEnv = { DB: runtime.db, LOADER_PASSWORD: secret, CF_API_TOKEN: token };
  assert.equal(await helpers.getCloudflareToken(runtimeEnv), token, "runtime secret takes precedence");
  assert.equal(runtime.values.has("cf_token"), false, "obsolete plaintext D1 token is removed when runtime secret is authoritative");
  assert.equal(runtime.values.has("cf_token_enc"), false, "obsolete encrypted D1 token is removed when runtime secret is authoritative");
  await helpers.saveCloudflareToken(runtimeEnv, token);
  assert.equal(runtime.values.has("cf_token"), false);
  assert.equal(runtime.values.has("cf_token_enc"), false, "runtime secret must not be copied into D1");
});


test("Cloudflare redeploy preserves required Worker secrets and refuses unknown secrets", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const start = source.indexOf("function Nr(");
  const end = source.indexOf("async function Hr(", start);
  assert.ok(start >= 0 && end > start, "binding normalizer must exist");
  const { Nr } = vm.runInNewContext(source.slice(start, end) + ";({ Nr })");
  const env = {
    LOADER_PASSWORD: "a-strong-loader-password-123",
    CF_TOKEN_ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef",
    PROXY_SECRET: "telegram-proxy-secret"
  };
  const existing = [
    { type: "d1", name: "DB", database_id: "database-id" },
    { type: "plain_text", name: "HTTP_TRANSPORTS", text: "true" },
    { type: "secret_text", name: "LOADER_PASSWORD" },
    { type: "secret_text", name: "CF_TOKEN_ENCRYPTION_KEY" },
    { type: "secret_text", name: "PROXY_SECRET" }
  ];
  const normalized = Nr(existing, "cloudflare-api-token", "account-id", false, env);
  const byName = new Map(normalized.bindings.map(binding => [binding.name, binding]));
  assert.equal(byName.get("DB").id, "database-id");
  assert.equal(byName.get("HTTP_TRANSPORTS").text, "true");
  assert.equal(byName.get("CF_API_TOKEN").text, "cloudflare-api-token");
  assert.equal(byName.get("CF_ACCOUNT_ID").text, "account-id");
  assert.equal(byName.get("LOADER_PASSWORD").text, env.LOADER_PASSWORD);
  assert.equal(byName.get("CF_TOKEN_ENCRYPTION_KEY").text, env.CF_TOKEN_ENCRYPTION_KEY);
  assert.equal(byName.get("PROXY_SECRET").text, env.PROXY_SECRET);
  assert.throws(
    () => Nr([...existing, { type: "secret_text", name: "OLD_SECRET" }], "token", "account", false, env),
    /OLD_SECRET/,
    "redeploy must stop rather than silently delete an unknown secret"
  );
  assert.throws(() => Nr(existing, "token", "account", false, {}), /LOADER_PASSWORD/, "redeploy must require the Loader secret first");
  assert.throws(
    () => Nr(existing.filter(binding => binding.name !== "DB"), "token", "account", false, env),
    /required D1 binding 'DB'/,
    "redeploy must not remove the required D1 binding"
  );
  assert.throws(
    () => Nr(existing, "token", "account", false, { LOADER_PASSWORD: env.LOADER_PASSWORD, PROXY_SECRET: env.PROXY_SECRET }),
    /CF_TOKEN_ENCRYPTION_KEY/,
    "redeploy must not drop an existing encryption key binding"
  );
  assert.throws(
    () => Nr(existing, "token", "account", false, { LOADER_PASSWORD: env.LOADER_PASSWORD, CF_TOKEN_ENCRYPTION_KEY: env.CF_TOKEN_ENCRYPTION_KEY }),
    /PROXY_SECRET/,
    "redeploy must not drop an existing Telegram proxy secret"
  );
  assert.throws(
    () => Nr(existing, "token", "account", false, { CF_TOKEN_ENCRYPTION_KEY: env.CF_TOKEN_ENCRYPTION_KEY, PROXY_SECRET: env.PROXY_SECRET }),
    /LOADER_PASSWORD/,
    "redeploy must not drop the required Loader secret"
  );
  assert.throws(
    () => Nr(existing, "token", "account", false, { LOADER_PASSWORD: env.LOADER_PASSWORD, CF_TOKEN_ENCRYPTION_KEY: env.CF_TOKEN_ENCRYPTION_KEY }),
    /PROXY_SECRET/,
    "redeploy must not drop an existing Telegram proxy secret"
  );
  assert.throws(
    () => Nr(existing, "token", "account", false, { ...env, CF_TOKEN_ENCRYPTION_KEY: "too-short" }),
    /shorter than 32 characters/,
    "redeploy must reject a weak encryption key"
  );
});



test("Cloudflare redeploy preserves existing runtime metadata", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const start = source.indexOf("function createWorkerUploadMetadata(");
  const end = source.indexOf("async function Hr(", start);
  assert.ok(start >= 0 && end > start, "metadata builder must exist");
  const { createWorkerUploadMetadata } = vm.runInNewContext(
    source.slice(start, end) + ";({ createWorkerUploadMetadata })"
  );
  const settings = {
    compatibility_date: "2025-11-01",
    compatibility_flags: ["nodejs_compat", "streams_enable_constructors"],
    limits: { cpu_ms: 100, subrequests: 1000 },
    logpush: true,
    tail_consumers: [{ service: "log-worker", environment: "production" }],
    observability: { enabled: true, head_sampling_rate: 0.25 },
    cache_options: { enabled: true, cross_version_cache: true },
    tags: ["production", "eskimi"],
    usage_model: "unbound",
    containers: [{ class_name: "ProxyContainer" }],
    code_update_strategy: { mode: "immediate" },
    assets: { config: { run_worker_first: true } },
    placement: { mode: "smart" }
  };
  const migrations = { new_tag: "v2", old_tag: "v1", steps: [{ deleted_classes: ["OldSession"] }] };
  const metadata = createWorkerUploadMetadata("worker-v2.js", [{ type: "d1", name: "DB", database_id: "db-id" }], settings, null, migrations);
  assert.equal(metadata.compatibility_date, settings.compatibility_date);
  assert.equal(metadata.compatibility_flags.includes("streams_enable_constructors"), true);
  assert.equal(metadata.compatibility_flags.filter(flag => flag === "nodejs_compat").length, 1);
  for (const key of ["limits", "logpush", "tail_consumers", "observability", "cache_options", "tags", "usage_model", "containers", "code_update_strategy"]) {
    assert.equal(JSON.stringify(metadata[key]), JSON.stringify(settings[key]), `redeploy must preserve ${key}`);
  }
  assert.equal(JSON.stringify(metadata.placement), JSON.stringify(settings.placement));
  assert.equal(metadata.keep_assets, true, "existing static assets must survive Worker code uploads");
  assert.equal(JSON.stringify(metadata.migrations), JSON.stringify(migrations));
  const override = createWorkerUploadMetadata("worker-v3.js", [], settings, { mode: "targeted", target: [{ region: "weur" }] });
  assert.equal(JSON.stringify(override.placement), JSON.stringify({ mode: "targeted", target: [{ region: "weur" }] }));
  assert.ok(source.includes("Refusing Worker deployment because existing Worker settings could not be read."));
});


test("external UI and connectivity URLs are version-pinned and HTTPS-only", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  assert.ok(source.includes("https://cdn.jsdelivr.net/gh/Salehhfhc/eskimi-panel@main/assets/vendor/tailwindcss-3.4.17.min.js"));
  assert.ok(!source.includes("https://cdn.tailwindcss.com/3.4.17"), "Tailwind must be served from the project mirror at runtime");
  assert.ok(!source.includes('https://cdn.tailwindcss.com"'), "unversioned Tailwind CDN must not return");
  assert.ok(source.includes("https://www.gstatic.com/generate_204"));
  assert.ok(!source.includes("http://www.gstatic.com/generate_204"));
});


test("pinned CDN assets have matching SRI tags wherever CORS permits", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const manifest = JSON.parse(await readFile(new URL("../CDN_INTEGRITY.json", import.meta.url), "utf8"));
  const tags = [...source.matchAll(/<(?:script|link)[^>]*>/gi)].map(match => match[0]);
  for (const asset of manifest.assets) {
    const tag = tags.find(candidate => candidate.includes(asset.url));
    assert.ok(tag, `missing UI tag for ${asset.url}`);
    if (asset.sri) {
      assert.ok(tag.includes(`integrity="${asset.integrity}"`), `missing SRI for ${asset.url}`);
      assert.ok(tag.includes('crossorigin="anonymous"'), `missing CORS mode for ${asset.url}`);
    } else {
      assert.ok(!tag.includes("integrity="), `unexpected SRI for CORS-incompatible asset ${asset.url}`);
    }
  }
});


test("live Cloudflare smoke workflow requires an explicit HTTPS Worker URL", async () => {
  const workflow = await readFile(new URL("../.github/workflows/cloudflare-smoke.yml", import.meta.url), "utf8");
  const script = await readFile(new URL("./cloudflare-smoke.mjs", import.meta.url), "utf8");
  const browserScript = await readFile(new URL("./cloudflare-browser-smoke.mjs", import.meta.url), "utf8");
  assert.ok(workflow.includes("workflow_dispatch"));
  assert.ok(workflow.includes("CLOUDFLARE_WORKER_URL"));
  assert.ok(workflow.includes("node tests/cloudflare-smoke.mjs"));
  assert.ok(script.includes('base.protocol, "https:"'));
  assert.ok(script.includes('healthBody.ok, true'));
  assert.ok(script.includes('healthBody.d1, "ok"'));
  assert.ok(workflow.includes("playwright@1.58.0"));
  assert.ok(workflow.includes("CLOUDFLARE_LOADER_PASSWORD"));
  assert.ok(workflow.includes("CLOUDFLARE_ALLOWED_HOST"));
  assert.ok(script.includes("isIP(base.hostname)"));
  assert.ok(script.includes("base.hostname.toLowerCase(), allowedHost"));
  assert.ok(browserScript.includes("base.hostname.toLowerCase(), allowedHost"));
  assert.ok(browserScript.includes("Refusing to send the Loader password"));
  assert.ok(browserScript.includes("Panel navigation must remain on the approved origin"));
  assert.ok(browserScript.includes("CLOUDFLARE_LOADER_PASSWORD"));
  assert.ok(browserScript.includes("isIP(base.hostname)"));
  assert.ok(script.includes("base.port, \"\""));
  assert.ok(browserScript.includes("base.port, \"\""));
  assert.ok(browserScript.includes("chromium.launch"));
  assert.ok(browserScript.includes('loaderForm.waitFor({ state: "detached"'));
  assert.ok(browserScript.includes("new URL(page.url()).origin, base.origin"));
  assert.ok(browserScript.includes("SRI/CORS error"));
  assert.ok(script.includes('new URL("/_eskimi/health", base)'));
  assert.ok(script.includes('panelHtml.includes("loader-unlock")'));
});


test("public ESKIMI health endpoint performs a D1 query without exposing internals", async () => {
  const ctx = { waitUntil() {} };
  const DB = {
    prepare(sql) {
      assert.equal(sql, "SELECT 1 AS ok");
      return { async first() { return { ok: 1 }; } };
    }
  };
  const response = await worker.fetch(new Request("https://example.test/_eskimi/health"), { DB }, ctx);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, d1: "ok" });

  const brokenDb = {
    prepare() { return { async first() { throw new Error("private D1 details must not leak"); } }; }
  };
  const failed = await worker.fetch(new Request("https://example.test/_eskimi/health"), { DB: brokenDb }, ctx);
  assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), { ok: false, d1: "error" });

  const wrongMethod = await worker.fetch(new Request("https://example.test/_eskimi/health", { method: "POST" }), { DB }, ctx);
  assert.equal(wrongMethod.status, 405);
  const missingDb = await worker.fetch(new Request("https://example.test/_eskimi/health"), {}, ctx);
  assert.equal(missingDb.status, 503);
  assert.deepEqual(await missingDb.json(), { ok: false, d1: "missing" });
});


test("Pages placement patch preserves existing D1 and Durable Object bindings", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const start = source.indexOf("buildPagesPatchBody(t,e){");
  const end = source.indexOf(",async patchPagesProjectConfig", start);
  assert.ok(start >= 0 && end > start, "Pages patch builder must exist");
  const declaration = "function " + source.slice(start, end);
  const { buildPagesPatchBody } = vm.runInNewContext(
    declaration + ";({ buildPagesPatchBody })",
    { ln: (flags) => flags || [] }
  );
  const production = {
    compatibility_date: "2026-06-01",
    compatibility_flags: ["nodejs_compat"],
    d1_databases: [{ binding: "DB", database_id: "d1-id" }],
    durable_object_namespaces: [{ binding: "SESSIONS", namespace_id: "do-id" }],
    kv_namespaces: [{ binding: "CACHE", id: "kv-id" }],
    r2_buckets: [{ binding: "FILES", bucket_name: "files" }],
    services: [{ binding: "API", service: "api-worker" }],
    queues: [{ binding: "EVENTS", queue: "events" }],
    analytics_engine_datasets: [{ binding: "METRICS", dataset: "metrics" }],
    vars: { PUBLIC_HOSTNAME: { type: "plain_text", value: "panel.example" } },
    env_vars: { HTTP_TRANSPORTS: { type: "plain_text", value: "true" } }
  };
  const placement = { mode: "smart" };
  const result = buildPagesPatchBody({ production }, placement);
  const actual = JSON.parse(JSON.stringify(result.deployment_configs.production));
  assert.deepEqual(actual, { ...production, placement });
  assert.throws(
    () => buildPagesPatchBody({ production: { d1_databases: [{ binding: "DB", database_id: "d1-id" }], env_vars: { SECRET: { type: "secret_text" } } } }, placement),
    /redacted Pages secret/
  );
  assert.throws(
    () => buildPagesPatchBody({ production: { d1_databases: [{ binding: "DB", database_id: "d1-id" }], vars: { SECRET: { type: "secret_text", value: "[redacted]" } } } }, placement),
    /redacted Pages secret/
  );
  assert.throws(
    () => buildPagesPatchBody({ production: { compatibility_flags: ["nodejs_compat"] } }, placement),
    /required D1 binding 'DB' is missing/
  );
});


test("Pages placement patches preserve all existing binding and runtime config families", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const start = source.indexOf("buildPagesPatchBody(");
  const end = source.indexOf(",async patchPagesProjectConfig", start);
  assert.ok(start >= 0 && end > start, "Pages config builder must exist");
  const method = source.slice(start, end);
  const { buildPagesPatchBody } = vm.runInNewContext(
    `const ln = (flags) => Array.isArray(flags) ? flags : ["nodejs_compat"]; const api = {${method}}; ({ buildPagesPatchBody: api.buildPagesPatchBody })`
  );
  const production = {
    compatibility_date: "2025-11-01",
    compatibility_flags: ["nodejs_compat", "streams_enable_constructors"],
    d1_databases: [{ binding: "DB", database_id: "d1-id" }],
    durable_object_namespaces: [{ binding: "SESSIONS", namespace_id: "do-id" }],
    kv_namespaces: [{ binding: "CACHE", id: "kv-id" }],
    r2_buckets: [{ binding: "BUCKET", bucket_name: "assets" }],
    services: [{ binding: "API", service: "api-worker" }],
    queues: [{ binding: "QUEUE", queue: "jobs" }],
    analytics_engine_datasets: [{ binding: "ANALYTICS", dataset: "usage" }],
    hyperdrive: [{ binding: "HYPERDRIVE", id: "hyper-id" }],
    vectorize: [{ binding: "VECTOR", index_name: "index" }],
    ai: [{ binding: "AI", scope: "account" }],
    dispatch_namespaces: [{ binding: "DISPATCH", namespace: "dispatch" }],
    send_email: [{ name: "EMAIL" }],
    mtls_certificates: [{ binding: "MTLS", certificate_id: "cert" }],
    logfwdr: [{ name: "LOG" }],
    pipelines: [{ binding: "PIPELINE", pipeline: "events" }],
    assets: { directory: "./public" },
    limits: { cpu_ms: 100 },
    observability: { enabled: true },
    vars: { FEATURE_FLAG: "on" },
    env_vars: { ENV_FLAG: "on" },
    containers: [{ class_name: "Container" }],
    cache_options: { enabled: true },
    usage_model: "unbound",
    tags: ["production"],
    tail_consumers: [{ service: "logs" }],
    placement: { mode: "smart" }
  };
  const existing = { production };
  const target = { mode: "targeted", target: [{ region: "weur" }] };
  const patch = buildPagesPatchBody(existing, target).deployment_configs.production;
  for (const key of Object.keys(production)) {
    if (key === "placement") continue;
    assert.equal(JSON.stringify(patch[key]), JSON.stringify(production[key]), `Pages patch must preserve ${key}`);
  }
  assert.equal(JSON.stringify(patch.placement), JSON.stringify(target));
  const unchanged = buildPagesPatchBody(existing, null).deployment_configs.production;
  assert.equal(JSON.stringify(unchanged.placement), JSON.stringify(production.placement));
  const cleared = buildPagesPatchBody(existing, {}).deployment_configs.production;
  assert.equal(JSON.stringify(cleared.placement), "{}");
  assert.throws(
    () => buildPagesPatchBody({ production: { compatibility_date: "2025-11-01" } }, target),
    /required D1 binding 'DB'/,
    "Pages placement updates must refuse to drop the required D1 binding"
  );
  assert.throws(
    () => buildPagesPatchBody({ production: { d1_databases: [{ binding: "DB", database_id: "d1-id" }], vars: { API_KEY: { type: "secret_text", text: "[redacted]" } } } }, null),
    /Cannot safely preserve redacted Pages secret/,
    "Pages redeploy must fail closed instead of wiping unreadable secret values"
  );
  const pagesXhttpStart = source.indexOf("async ensurePagesXhttpHubBinding");
  const pagesXhttpEnd = source.indexOf("async handleApi", pagesXhttpStart);
  const pagesXhttp = source.slice(pagesXhttpStart, pagesXhttpEnd);
  assert.ok(pagesXhttp.includes("this.buildPagesPatchBody"));
  assert.ok(!pagesXhttp.includes('deployment_configs:{production:{durable_object_namespaces:'));

  const patchStart = source.indexOf("async patchPagesProjectConfig");
  const patchEnd = source.indexOf("async ensurePagesXhttpHubBinding", patchStart);
  const patcher = source.slice(patchStart, patchEnd);
  assert.ok(patchStart >= 0 && patchEnd > patchStart);
  assert.ok(!patcher.includes('a({deployment_configs:{production:{placement:g}}})'), "Pages placement must not send a partial config that could drop bindings");

});

test("Worker placement and XHTTP redeploys preserve settings and fail closed on unreadable metadata", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const placementStart = source.indexOf('if(e.pathname==="/api/update-placement"');
  const xhttpStart = source.indexOf('if(e.pathname==="/api/xhttp-do/setup"');
  const nextRoute = source.indexOf('if(e.pathname==="/api/placement-status"', xhttpStart);
  assert.ok(placementStart >= 0 && xhttpStart > placementStart && nextRoute > xhttpStart);
  const placementRoute = source.slice(placementStart, xhttpStart);
  const xhttpRoute = source.slice(xhttpStart, nextRoute);
  assert.ok(placementRoute.includes("createWorkerUploadMetadata("));
  assert.ok(placementRoute.includes("Refusing Worker placement update because existing settings could not be read."));
  assert.ok(placementRoute.includes("Refusing Worker placement update because existing bindings could not be read."));
  assert.ok(!placementRoute.includes("Nr(x.result||[]"));

  assert.ok(placementRoute.includes("Invalid Cloudflare placement region."));
  assert.ok(placementRoute.includes("Invalid country code."));
  assert.ok(xhttpRoute.includes("createWorkerUploadMetadata("));
  assert.ok(xhttpRoute.includes("Refusing XHTTP setup because existing Worker settings could not be read."));
  assert.ok(xhttpRoute.includes("Refusing XHTTP setup because existing Worker bindings could not be read."));
  assert.ok(!xhttpRoute.includes("Nr(b.result||[]"));

  assert.ok(!placementRoute.includes('compatibility_date:"2026-07-10"'));
  assert.ok(!xhttpRoute.includes('compatibility_date:"2026-07-10"'));
});


test("Loader unlock rate limit blocks repeated failures and clears after success", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const start = source.indexOf("function eskimiLoaderRateState(");
  const end = source.indexOf("async function Yn(", start);
  assert.ok(start >= 0 && end > start, "Loader rate-limit helpers must exist");
  const helpers = source.slice(start, end);
  const attempts = new Map();
  const { eskimiLoaderRateState, eskimiRecordLoaderFailure, eskimiClearLoaderFailures } =
    vm.runInNewContext(helpers + ";({ eskimiLoaderRateState, eskimiRecordLoaderFailure, eskimiClearLoaderFailures })", { Ge: attempts });

  const ip = "203.0.113.77";
  for (let i = 0; i < 10; i++) {
    const now = 1000 + i * 1000;
    const state = eskimiLoaderRateState(ip, now, attempts);
    assert.equal(state.blocked, false);
    eskimiRecordLoaderFailure(state, now, attempts);
  }
  const blocked = eskimiLoaderRateState(ip, 12000, attempts);
  assert.equal(blocked.blocked, true);
  assert.ok(blocked.retryAfter > 0 && blocked.retryAfter <= 900);

  const expired = eskimiLoaderRateState(ip, 910001, attempts);
  assert.equal(expired.blocked, false);
  eskimiClearLoaderFailures(expired.key, attempts);
  assert.equal(attempts.has(expired.key), false);

  const unlockBlock = source.slice(source.indexOf('if(e.pathname==="/loader-unlock")'), source.indexOf("const ce=new Map"));
  assert.ok(unlockBlock.includes("eskimiLoaderRateState"));
  assert.ok(unlockBlock.includes("eskimiRecordLoaderFailure"));
  assert.ok(unlockBlock.includes('"Retry-After"'));
});


test("Loader login rate-limits repeated failures per client IP", async () => {
  const env = { DB: {}, LOADER_PASSWORD: "test-loader-password-2026" };
  const ctx = { waitUntil() {} };
  const ip = "198.51.100.201";
  for (let attempt = 0; attempt < 10; attempt++) {
    const form = new FormData();
    form.set("password", "incorrect-password");
    const response = await worker.fetch(new Request("https://example.test/loader-unlock", {
      method: "POST",
      headers: { "CF-Connecting-IP": ip },
      body: form
    }), env, ctx);
    assert.equal(response.status, 401, `attempt ${attempt + 1} should be rejected normally`);
  }
  const blockedForm = new FormData();
  blockedForm.set("password", "incorrect-password");
  const blocked = await worker.fetch(new Request("https://example.test/loader-unlock", {
    method: "POST",
    headers: { "CF-Connecting-IP": ip },
    body: blockedForm
  }), env, ctx);
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("retry-after")) > 0);

  const otherForm = new FormData();
  otherForm.set("password", env.LOADER_PASSWORD);
  const otherIp = await worker.fetch(new Request("https://example.test/loader-unlock", {
    method: "POST",
    headers: { "CF-Connecting-IP": "198.51.100.202" },
    body: otherForm
  }), env, ctx);
  assert.equal(otherIp.status, 302, "rate limit must be isolated by client IP");
});


test("Loader password comparison uses constant-time SHA-256 digest comparison", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const start = source.indexOf("async function eskimiConstantTimeEqual(");
  const end = source.indexOf("async function Yn(", start);
  assert.ok(start >= 0 && end > start, "constant-time comparison helper must exist");
  const helper = source.slice(start, end);
  const { eskimiConstantTimeEqual } = vm.runInNewContext(
    helper + ";({ eskimiConstantTimeEqual })",
    { crypto: webcrypto, TextEncoder }
  );
  assert.equal(await eskimiConstantTimeEqual("correct horse battery", "correct horse battery"), true);
  assert.equal(await eskimiConstantTimeEqual("correct horse battery", "wrong password"), false);
  assert.equal(await eskimiConstantTimeEqual("", "wrong password"), false);

  const loaderGuard = source.slice(source.indexOf('if(e.pathname==="/loader-unlock")'), source.indexOf("const ce=new Map"));
  assert.ok(loaderGuard.includes("await eskimiConstantTimeEqual(s,env.LOADER_PASSWORD)"));
  assert.ok(!loaderGuard.includes("s===env.LOADER_PASSWORD"));
});


test("Loader unlock endpoint enforces IP throttling and clears attempts after a valid password", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const start = source.indexOf("function eskimiLoaderRateState(");
  const end = source.indexOf("const ce=new Map", start);
  assert.ok(start >= 0 && end > start, "Loader auth helpers and guard must exist");
  const code = source.slice(start, end);
  const attempts = new Map();
  let suppliedPassword = "incorrect";
  const { Yn } = vm.runInNewContext(code + ";({ Yn })", {
    Ge: attempts,
    Oe: async () => ({ password: suppliedPassword }),
    Zr: async () => "signed-session",
    $r: "eskimi_loader",
    $n: 2592000,
    Response,
    crypto: webcrypto,
    TextEncoder
  });
  const env = { LOADER_PASSWORD: "a-strong-loader-password-123" };
  const makeRequest = () => new Request("https://example.test/loader-unlock", {
    method: "POST",
    headers: {
      "Accept": "application/json",
      "Content-Type": "application/json",
      "CF-Connecting-IP": "203.0.113.88"
    },
    body: JSON.stringify({ password: suppliedPassword })
  });

  for (let i = 0; i < 10; i++) {
    const response = await Yn(makeRequest(), new URL("https://example.test/loader-unlock"), env);
    assert.equal(response.status, 401);
  }
  const blocked = await Yn(makeRequest(), new URL("https://example.test/loader-unlock"), env);
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("Retry-After")) > 0);

  suppliedPassword = env.LOADER_PASSWORD;
  attempts.set("loader:203.0.113.88", { count: 9, lastAttempt: Date.now() });
  const success = await Yn(makeRequest(), new URL("https://example.test/loader-unlock"), env);
  assert.equal(success.status, 200);
  assert.equal(attempts.has("loader:203.0.113.88"), false);
  assert.match(success.headers.get("Set-Cookie"), /HttpOnly; Secure; SameSite=Lax/);
});


test("Loader rate limiter enforces per-IP windows, resets after expiry, and prunes stale entries", async () => {
  const workerSource = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const start = workerSource.indexOf("function eskimiLoaderRateState(");
  const end = workerSource.indexOf("async function eskimiConstantTimeEqual(", start);
  assert.ok(start >= 0 && end > start, "Loader rate-limit helpers must exist");
  const helpers = workerSource.slice(start, end);
  const { eskimiLoaderRateState, eskimiRecordLoaderFailure, eskimiClearLoaderFailures } =
    vm.runInNewContext(`${helpers};({ eskimiLoaderRateState, eskimiRecordLoaderFailure, eskimiClearLoaderFailures })`);

  const attempts = new Map();
  const baseTime = 1_800_000_000_000;
  for (let count = 1; count <= 10; count++) {
    const state = eskimiLoaderRateState("203.0.113.10", baseTime + count * 1000, attempts);
    assert.equal(state.blocked, false, "the current request is allowed until ten failures have been recorded");
    eskimiRecordLoaderFailure(state, baseTime + count * 1000, attempts);
  }
  const blocked = eskimiLoaderRateState("203.0.113.10", baseTime + 11_000, attempts);
  assert.equal(blocked.blocked, true, "the eleventh attempt must be blocked");
  assert.ok(blocked.retryAfter > 0 && blocked.retryAfter <= 900, "retry-after must be bounded by the 15-minute window");

  const otherIp = eskimiLoaderRateState("203.0.113.11", baseTime + 11_000, attempts);
  assert.equal(otherIp.blocked, false, "one client's failures must not block a different client");

  const afterWindow = eskimiLoaderRateState("203.0.113.10", baseTime + 15 * 60_000 + 11_000, attempts);
  assert.equal(afterWindow.blocked, false, "the limit must expire after 15 minutes");
  eskimiClearLoaderFailures(afterWindow.key, attempts);
  assert.equal(attempts.has(afterWindow.key), false, "successful authentication must clear that client's failure counter");

  const crowded = new Map();
  for (let index = 0; index < 257; index++) {
    crowded.set(`loader:stale-${index}`, { count: 10, lastAttempt: baseTime - 901_000 });
  }
  const fresh = eskimiLoaderRateState("203.0.113.12", baseTime, crowded);
  assert.equal(fresh.blocked, false);
  assert.equal(crowded.size, 0, "stale counters must be pruned when the in-memory map exceeds its bound");
  eskimiRecordLoaderFailure(fresh, baseTime, crowded);
  assert.equal(crowded.size, 1, "the current client counter should be recorded after pruning");

  const recent = new Map();
  for (let index = 0; index < 400; index++) {
    recent.set(`loader:recent-${index}`, { count: 1, lastAttempt: baseTime + index });
  }
  const bounded = eskimiLoaderRateState("203.0.113.13", baseTime + 500, recent);
  assert.equal(bounded.blocked, false);
  eskimiRecordLoaderFailure(bounded, baseTime + 500, recent);
  assert.ok(recent.size <= 256, "fresh attacker-controlled IP keys must not grow the isolate map without bound");
  assert.ok(recent.has(bounded.key), "the current client's counter must be retained after eviction");
});
