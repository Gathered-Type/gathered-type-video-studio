# Set up Gladframe (Video Studio)

Run the editor on the owner’s Mac. No VPS or domain is needed. The editor has access to local files. Keep it on loopback and share exported videos. The owner chooses providers and enters keys in Settings. Review subscription, generation and rendering costs and obtain approval before paid work. Keep project files, media and settings backed up privately.

## Local setup

Use a fresh public clone with Node.js 24.22.3, npm, Python 3, Google Chrome and FFmpeg.

```sh
node setup.mjs check
node setup.mjs start
```

Open the welcome demo. Run `npm run doctor` before rendering. Missing provider keys are expected while exploring.

Leave the launcher running. In another terminal use `node setup.mjs verify` and `node setup.mjs stop`. Restart with `node setup.mjs start` without flags. Use `init` to prepare settings only. Add `--json` to any command for machine-readable events. A nonzero exit needs attention. Keep logs under `.gt-local/` private. If settings or data already exist, preserve them and use the [manual guide](../docs/GETTING_STARTED.md). Never reset unrelated services.

## Help the next person

If you fixed a setup problem or found a missing step, ask your agent to [prepare a pull request](../CONTRIBUTING.md). Review the proposed change together. Keep your settings and private data local, and share only what you approve.
