import test from "node:test";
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
