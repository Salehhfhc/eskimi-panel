import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, stat, readdir } from "node:fs/promises";
import path from "node:path";

const requiredFiles = [
  "ips.txt",
  "ip6.txt",
  "dom.txt",
  "version.txt",
  "message.txt",
  "vip-list"
];

for (const file of requiredFiles) {
  const info = await stat(file);
  assert.ok(info.isFile() && info.size > 0, `Required asset is missing or empty: ${file}`);
}

const vipList = JSON.parse(await readFile("vip-list", "utf8"));
assert.ok(Array.isArray(vipList) && vipList.length > 0, "vip-list must be a non-empty JSON array");
const seen = new Set();
for (const entry of vipList) {
  assert.ok(entry && typeof entry.name === "string", "each vip-list entry must have a name");
  assert.match(entry.name, /^[A-Z]{2}\.txt$/, `unsafe VIP asset name: ${entry.name}`);
  assert.ok(!seen.has(entry.name), `duplicate VIP asset: ${entry.name}`);
  seen.add(entry.name);
  const target = path.join("proxy_vip", entry.name);
  const info = await stat(target);
  assert.ok(info.isFile() && info.size > 0, `VIP list entry has no data file: ${target}`);
}

for (const directory of ["proxy", "proxy_vip"]) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = entries.filter(entry => entry.isFile() && entry.name.endsWith(".txt"));
  assert.ok(files.length > 0, `Required runtime directory has no text data: ${directory}`);
}

console.log(`Validated ${vipList.length} VIP files and required runtime asset directories.`);

const tailwindPath = "assets/vendor/tailwindcss-3.4.17.min.js";
const tailwind = await readFile(tailwindPath);
const tailwindSRI = `sha384-${createHash("sha384").update(tailwind).digest("base64")}`;
assert.equal(
  tailwindSRI,
  "sha384-igm5BeiBt36UU4gqwWS7imYmelpTsZlQ45FZf+XBn9MuJbn4nQr7yx1yFydocC/K",
  "vendored Tailwind runtime must match the pinned CDN release"
);
const tailwindLicense = await readFile("third_party/licenses/tailwindcss-MIT.txt", "utf8");
assert.match(tailwindLicense, /MIT License/);
assert.match(tailwindLicense, /Copyright \(c\) Tailwind Labs, Inc\./);
