import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const manifest = JSON.parse(await readFile(new URL("../CDN_INTEGRITY.json", import.meta.url), "utf8"));
const worker = await readFile(new URL("../worker.js", import.meta.url), "utf8");
assert.ok(Array.isArray(manifest.assets) && manifest.assets.length > 0, "CDN integrity manifest must contain assets");

const tags = [...worker.matchAll(/<(?:script|link)\b[^>]*>/gi)].map(match => match[0]);
for (const asset of manifest.assets) {
  const tag = tags.find(candidate => candidate.includes(asset.url));
  assert.ok(tag, `Worker HTML must reference ${asset.url}`);
  if (asset.sri) {
    assert.ok(tag.includes(`integrity="${asset.integrity}"`), `Missing SRI for ${asset.url}`);
    assert.ok(tag.includes('crossorigin="anonymous"'), `Missing CORS mode for ${asset.url}`);
  } else {
    assert.ok(!/\bintegrity=/.test(tag), `Do not apply cross-origin SRI without CORS headers: ${asset.url}`);
  }

  if (asset.local_path) {
    const localBytes = await readFile(new URL("../" + asset.local_path, import.meta.url));
    const localHash = `sha384-${createHash("sha384").update(localBytes).digest("base64")}`;
    assert.equal(localHash, asset.integrity, `Vendored asset hash mismatch: ${asset.local_path}`);
  }

  const fetchUrl = asset.source_url || asset.url;
  const response = await fetch(fetchUrl, { headers: { "User-Agent": "ESKIMI-CDN-integrity-check/1.0" } });
  assert.ok(response.ok, `CDN fetch failed for ${fetchUrl}: HTTP ${response.status}`);
  const body = Buffer.from(await response.arrayBuffer());
  const actual = `sha384-${createHash("sha384").update(body).digest("base64")}`;
  assert.equal(actual, asset.integrity, `CDN content changed for ${asset.url}`);
  if (asset.source_cors ?? asset.cors) {
    const allowOrigin = response.headers.get("access-control-allow-origin");
    assert.ok(allowOrigin === "*" || allowOrigin, `CORS header missing for ${asset.url}`);
  }
  console.log(`Verified ${asset.url} from ${fetchUrl} (${body.length} bytes, SRI ${asset.sri ? "enabled" : "not available"})`);
}
