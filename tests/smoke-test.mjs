import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

test("Worker exports a fetch handler", () => {
  assert.equal(typeof worker.fetch, "function");
});

test("missing D1 binding fails closed with a controlled response", async () => {
  const response = await worker.fetch(
    new Request("https://example.test/"),
    {},
    { waitUntil() {} }
  );
  assert.equal(response.status, 500);
  assert.match(response.headers.get("content-type") || "", /text\/plain|text\/html|application\/json/i);
});
