import assert from "node:assert/strict";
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
