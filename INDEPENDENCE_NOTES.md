# ESKIMI Panel — asset independence and security

- Legacy ESKIMI data URLs in Worker point to this repository.
- The source-download URL points to `worker.js` (not the old `_worker.js` path).
- A daily/manual workflow mirrors selected runtime files from the owner’s legacy repository.
- The hard-coded loader password was removed. Protected panel routes now require Cloudflare secret `LOADER_PASSWORD` (minimum 16 characters); if absent/too short they fail closed with HTTP 503.
- Set it using `npx wrangler secret put LOADER_PASSWORD` or Cloudflare Dashboard → Workers & Pages → Settings → Variables and Secrets. Never commit the value.
- `aradava/proxy-atlas` remains an external source because the inspected repository did not establish a clear redistribution license.
- Third-party UI CDNs remain; replacing them needs a separate bundling and browser regression pass.
- Cloudflare D1, Durable Objects, Sockets, and WebSocket features still need real deployment bindings and integration tests.
