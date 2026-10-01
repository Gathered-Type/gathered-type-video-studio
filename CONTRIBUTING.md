# Contributing to Gladframe

Use [the first-run guide](docs/GETTING_STARTED.md) to install the workspace. Changes to code, docs and scoped
technical lessons are welcome. Open an issue to discuss substantial behavior changes before implementation.

## Development workflow

1. Fork the repository and create a focused branch.
2. Install dependencies with `npm ci`, then run `npm run setup`.
3. Make the change and run `npm test`. Run syntax checks for changed JavaScript and Python files.
4. For UI changes, start the editor and run `node editor/test-ui.mjs http://localhost:3351 /tmp/gladframe-ui home editor:welcome`.
   Settings changes can also use `node editor/test-settings.mjs http://localhost:3351 /tmp/gladframe-settings`.
5. Open a pull request describing the problem, resulting behavior, checks and any migration steps or provider costs.

Tests use local fixtures and headless Chrome without paid providers. The settings browser test intercepts writes so real keys and preferences stay untouched.
Use a disposable local project for tests that edit compositions; `editor/test-flows.mjs` changes its target project.

## What to include

Keep changes focused and document user-facing setup or behavior changes. Contributions to the knowledge library
follow [its curation guide](knowledge/CONTRIBUTING.md).

Do not commit API keys, `.env`, local production projects, article extracts, chat logs, generated audio, rendered
video or assets you cannot redistribute. Only the original welcome demo is bundled. Keep fixtures synthetic and
free of provider credentials. Report vulnerabilities through [the security policy](SECURITY.md).

By contributing, you agree that your contribution is licensed under AGPL-3.0-only.
