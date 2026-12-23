import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const manifest = JSON.parse(await readFile(new URL("../CDN_INTEGRITY.json", import.meta.url), "utf8"));
const dependency = manifest.assets.find(asset => asset.source_url === "https://cdn.tailwindcss.com/3.4.17");
if (!dependency || !dependency.local_path || !dependency.license_url || !dependency.license_path) throw new Error("Tailwind vendor entry is missing asset or license paths in CDN_INTEGRITY.json");

const response = await fetch(dependency.source_url, {
  headers: { "User-Agent": "ESKIMI-Tailwind-vendor/1.0" }
});
if (!response.ok) throw new Error(`Tailwind CDN fetch failed: HTTP ${response.status}`);
const bytes = Buffer.from(await response.arrayBuffer());
const actual = `sha384-${createHash("sha384").update(bytes).digest("base64")}`;
if (actual !== dependency.integrity) {
  throw new Error(`Tailwind CDN content changed; expected ${dependency.integrity}, got ${actual}`);
}

const destination = new URL("../" + dependency.local_path, import.meta.url);
await mkdir(path.dirname(destination.pathname), { recursive: true });
try {
  const existing = await readFile(destination);
  const existingHash = `sha384-${createHash("sha384").update(existing).digest("base64")}`;
  if (existingHash !== dependency.integrity) throw new Error("Existing vendored Tailwind asset has an unexpected hash; refusing to overwrite it.");
  console.log(`Vendored Tailwind asset already matches ${dependency.integrity}`);
} catch (error) {
  if (error.code !== "ENOENT") throw error;
  await writeFile(destination, bytes);
  console.log(`Downloaded and verified Tailwind asset: ${dependency.local_path} (${bytes.length} bytes)`);
}

const licenseResponse = await fetch(dependency.license_url, {
  headers: { "User-Agent": "ESKIMI-Tailwind-vendor/1.0" }
});
if (!licenseResponse.ok) throw new Error(`Tailwind license fetch failed: HTTP ${licenseResponse.status}`);
const licenseText = await licenseResponse.text();
if (!licenseText.includes("MIT License") || !licenseText.includes("Copyright (c) Tailwind Labs, Inc.")) {
  throw new Error("Downloaded Tailwind license did not match the expected MIT license.");
}
const licenseDestination = new URL("../" + dependency.license_path, import.meta.url);
await mkdir(path.dirname(licenseDestination.pathname), { recursive: true });
await writeFile(licenseDestination, licenseText);
console.log(`Verified Tailwind license: ${dependency.license_path}`);
