# Contributing to Gladframe

Use [the first-run guide](docs/GETTING_STARTED.md) to install the workspace. Changes to code, docs and scoped
technical lessons are welcome. Open an issue to discuss substantial behavior changes before implementation.

## Share an improvement with your AI agent

You can ask your agent to do the Git work. For example, share a fix for captions that overlap on small screens. Keep the footage, brand assets and recordings private.

Copy this into your agent after you have tried the change locally.

> Help me share this improvement. Read CONTRIBUTING.md, check for similar work and prepare a small pull request. Show me exactly what would be public. Wait for my approval before you publish anything.

### Steps for the agent

1. Search [issues](https://github.com/Gathered-Type/gathered-type-video-studio/issues) and [pull requests](https://github.com/Gathered-Type/gathered-type-video-studio/pulls) for the same problem. If someone is already working on it, offer to help there. Discuss new features in an issue first. Follow [SECURITY.md](SECURITY.md) for security reports. Get approval before any public action, including opening an issue.

2. Start a clean branch from the public project’s latest `main`. Bring over just the reusable change. Never push the installation’s history. Use invented examples and only material the contributor has permission to share.

3. Test locally. Show the contributor the diff, commit details, proposed text and any screenshots. Check for credentials, personal data and private URLs. Explain what will become public. If they prefer to keep it local, leave a private patch or summary and stop.

4. With their approval, use their own Git identity and push the branch to their fork. Open one focused pull request against [`Gathered-Type/gathered-type-video-studio`](https://github.com/Gathered-Type/gathered-type-video-studio) on `main`. Explain the problem, what changed, which checks ran and how AI helped. Link related issues and follow any pull request template.

5. Give the contributor the link and help them respond to review. They should understand the change and be able to explain how they tested it.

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
