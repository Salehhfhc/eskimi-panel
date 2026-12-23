import { createHash } from "node:crypto";

const urls = [
  "https://cdn.tailwindcss.com/3.4.17",
  "https://cdn.jsdelivr.net/npm/sortablejs@1.15.2/Sortable.min.js",
  "https://cdn.jsdelivr.net/npm/qr-code-styling@1.5.0/lib/qr-code-styling.js",
  "https://cdn.jsdelivr.net/gh/rastikerdar/vazirmatn@v33.003/Vazirmatn-font-face.css",
  "https://cdn.jsdelivr.net/gh/lipis/flag-icons@7.3.2/css/flag-icons.min.css",
  "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"
];

for (const url of urls) {
  const response = await fetch(url, { headers: { "User-Agent": "ESKIMI-CDN-integrity-check/1.0" } });
  if (!response.ok) throw new Error(`CDN fetch failed: ${url} (HTTP ${response.status})`);
  const body = Buffer.from(await response.arrayBuffer());
  const integrity = `sha384-${createHash("sha384").update(body).digest("base64")}`;
  console.log(`${url}\t${integrity}\tbytes=${body.length}\tacao=${response.headers.get("access-control-allow-origin") || "missing"}`);
}
