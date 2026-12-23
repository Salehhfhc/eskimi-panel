# ESKIMI Panel — asset independence

This repository is the deployment source for the ESKIMI Cloudflare Worker.

## Runtime asset mirroring

The workflow `.github/workflows/mirror-eskimi-assets.yml` copies the data files and proxy lists maintained in the owner's legacy `Salehhfhc/eskimi` repository into this repository once per day (or on manual dispatch). The Worker now resolves these assets from this repository rather than the legacy repository.

After merging this change, run **Actions → Mirror ESKIMI runtime assets → Run workflow** once. The workflow needs the repository Actions setting to allow GitHub Actions to create and approve pull requests? No: it needs **Settings → Actions → General → Workflow permissions → Read and write permissions**.

## Dependencies not silently removed

- Public-proxy country data from `aradava/proxy-atlas` remains an optional external source. Its repository does not show a clear reuse license in the inspected README, so this change does not republish its data without permission. The Worker has its existing fallback behavior.
- UI libraries, Tailwind CDN, Vazirmatn font, and flag-icons remain third-party CDN assets. Removing these safely requires bundling and regression-testing the dashboard UI; they are not the old ESKIMI repository dependency.
- Cloudflare bindings (D1, Durable Objects, Sockets, WebSocketPair) remain required by the Worker.

## Safety

No Cloudflare secrets or passwords are added to this repository. Do not put credentials in source files or public Git history.
