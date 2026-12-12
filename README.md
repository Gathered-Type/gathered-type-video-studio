# Gladframe

Gladframe is an open-source, local motion-graphics studio for turning articles into editable portrait videos.
Build a video from an article with an AI assistant, refine its text and timing in the browser, then render an MP4.
Each composition is an HTML page animated with GSAP, with editable content and timing stored alongside it.

Gladframe is the Video Studio in [Gathered Type](https://gatheredtype.com), a set of open-source publishing apps for
Christian ministries. It installs and runs on its own.

Bring your own **Claude Code account or OpenRouter API key** for the assistant, and a **Google Gemini API key**
for generated music. Sound-effect providers are optional. Provider usage is billed to your own accounts.
You can explore the editor and the bundled silent demo without any API keys.

## Set up Gladframe with your AI agent

The editor runs on your Mac. You’ll need Node.js 24.22.3, Python 3, Chrome and FFmpeg.

Copy this prompt into an AI coding agent that can run commands.

```text
Help me run Gladframe on my Mac.
https://github.com/Gathered-Type/gathered-type-video-studio
Read AGENTS.md and setup/README.md. Check prerequisites and start the editor.
Show me the welcome demo and how to stop the editor. Keep it private.
Explain provider charges before I enter any keys in Settings.
If we fix a setup problem others may face, offer to draft a pull request. Keep
our details private and ask before sharing anything.
```

**Prefer to do it yourself?** [Follow the Mac setup guide](setup/README.md#local-setup) or [run the individual commands](#run-locally).

<details>
<summary>Instructions for AI agents</summary>

Read [AGENTS.md](AGENTS.md) and the [setup guide](setup/README.md) first. Preserve existing installations. Run `node setup.mjs check --json` and `node setup.mjs start --json` in a fresh clone. Keep the editor on this computer. Verify a running trial with `node setup.mjs verify --json`. Keep credentials in private settings.

</details>

**Help other teams.** Did you make setup easier or fix a bug? Your agent can [prepare a pull request](CONTRIBUTING.md) for you to review. For example, you could share a fix for captions that overlap on small screens while keeping the footage, brand assets and recordings private.

## Contents

- [Run locally](#run-locally)
- [Configure your workspace](#configure-your-workspace)
- [Make a video](#make-a-video)
- [Subtitle an existing video](#subtitle-an-existing-video)
- [Command-line workflow](#command-line-workflow)
- [Documentation](#documentation)
- [Development](#development)
- [License](#license)

## Run locally

The tested platform is **macOS**, with Git, **Node.js 22.12 or newer**, Python 3, Google Chrome and FFmpeg.
If you use Homebrew, install the command-line prerequisites with `brew install git node python ffmpeg`.
Install Chrome separately. See the [first-run guide](docs/GETTING_STARTED.md) for provider setup and platform notes.

```bash
git clone https://github.com/Gathered-Type/gathered-type-video-studio.git
cd gathered-type-video-studio
npm ci
npm run setup
npm run editor
```

Open [localhost:3351](http://localhost:3351). Keep the terminal running; press **Ctrl-C** to stop the editor.
`npm run setup` creates `.venv`, installs the Python dependencies and creates `.env` without overwriting existing keys.
It reports missing tools and services; API keys are not required to open the editor.

```bash
npm run doctor
```

The doctor checks local tools and configuration without printing keys or making paid API calls.
It exits with a nonzero status when something required for the complete AI workflow is missing.

## Configure your workspace

Open **Settings** to configure:

- **Brand:** organization name, article host, export prefix and logos. New workspaces use the Gladframe name and mark,
  a blank article host and the `gladframe` export prefix.
- **Writing:** your audience and perspective. Defaults stay faithful to the source article and target readers interested in its topic.
- **Reading and Fonts:** language reading rates, minimum text size, reading holds and allowed fonts.
- **Assistant:** Claude Code or OpenRouter, and the model to use.
- **API keys:** the provider keys below. Keys are stored locally in the git-ignored `.env` file.

| Provider | Purpose | Setup |
|---|---|---|
| Claude Code | Assistant through your signed-in local CLI | [Install Claude Code](https://code.claude.com/docs/en/setup), run `claude` and sign in |
| OpenRouter | Alternative assistant through an API key | Add `OPENROUTER_API_KEY` from [OpenRouter](https://openrouter.ai/settings/keys) |
| Google Gemini | Generated music through Lyria | Add `GEMINI_API_KEY` from [AI Studio](https://aistudio.google.com/apikey) and enable project billing |
| fal.ai | Optional generated sound effects | Add `FAL_AI_API_KEY` from [fal.ai](https://fal.ai/dashboard/keys) |
| ElevenLabs | Optional sound effects and clean subtitle transcription | Add `ELEVENLABS_API_KEY` from [ElevenLabs](https://elevenlabs.io/app/settings/api-keys) |

Choose one assistant provider. Review model availability, credits and billing with your provider before generation.
For detailed steps, see [Connect your own AI services](docs/GETTING_STARTED.md#connect-your-own-ai-services).

## Make a video

New to the studio? Choose **Getting started** on the Videos screen for a guided walkthrough. [Guide and startup preferences](docs/GETTING_STARTED.md#use-the-getting-started-guide)

1. Open **welcome** to try the timeline and editable text without generating paid assets. It uses original sample text and local assets.
2. Set your brand, audience and provider credentials in **Settings**.
3. Click **New video**, paste a public article URL and fetch the article. Use content and assets you have permission to adapt.
4. Click **Build it with the assistant**. This starts assistant usage and generated music on your provider accounts.
   Add “Skip generated sound effects” to the notes if you have no sound-effect provider.
5. Review the preview and adjust text, scene timing, music and sound.
6. Run **Checks**, render a draft and review it before making the final render.

The assistant stops before the final render. Exports go to `~/Movies/<export-prefix>-<slug>/`.
Editable compositions and assets remain in `videos/<slug>/`. Local production projects, generated media, chats,
keys and custom fonts are excluded from version control by default; the public checkout includes only the welcome demo.

The cost display records generation charges and estimates in each project's `costs.jsonl`.
Subscription usage and estimates can differ from actual billing; your provider account is the billing source.

## Subtitle an existing video

Open **Subtitles** on the editor home screen and upload a video. Pick its spoken language or **Auto-detect**, choose a style, and generate the captions. You can correct the timed words, save filler phrases by language, and export a captioned MP4 or SRT. Khmer has a dedicated local transcription model and font.

**Standard** and **Pauses only** run locally without API keys. **Clean captions** also removes fillers and false starts through ElevenLabs when you choose to send it the audio. [Subtitle setup and CLI examples](docs/GETTING_STARTED.md#subtitle-a-video)

## Command-line workflow

The editor runs the same tools you can use in a terminal. Follow the [production guide](docs/production.md)
for the composition contract, creative workflow, music configuration and render checks.

```bash
# Preview and check the bundled silent demo; no AI calls or provider keys.
node tools/readcheck.mjs videos/welcome
node tools/verify.mjs videos/welcome
node tools/render.mjs videos/welcome preview 1 5 9

# Fetch a source article for a new project.
tools/fetch_article.sh https://example.org/your-article/ videos/your-article
```

The article URL above is a placeholder; replace it with an accessible article.
The optional [gladframe-video Claude Code skill](.claude/skills/gladframe-video/SKILL.md) supports video work outside the editor.

## Documentation

- [First-run guide](docs/GETTING_STARTED.md): installation, keys, first video and troubleshooting.
- [Customization](docs/CUSTOMIZING.md): brand, audience, fonts and local assets.
- [Production guide](docs/production.md): editable composition format, creative direction, audio and export.
- [Reading guidance](docs/reading-guidance.md): language-specific reading limits and typography.
- [Knowledge library](knowledge/README.md): scoped technical lessons and attributed reference material.
- [Contributing](CONTRIBUTING.md) and [security policy](SECURITY.md).

## Development

```bash
npm ci
npm test
npm run editor
```

Tests use local fixtures and headless Chrome; they do not call AI providers. For browser checks against a running editor:

```bash
node editor/test-ui.mjs http://localhost:3351 /tmp/gladframe-ui home editor:welcome
node editor/test-settings.mjs http://localhost:3351 /tmp/gladframe-settings
node editor/test-generation-state.mjs http://localhost:3351 /tmp/gladframe-generation
```

The settings and generation checks intercept mutations and provider requests. See [CONTRIBUTING.md](CONTRIBUTING.md)
for contribution scope and checks. Native Windows is unsupported; Linux and WSL need adaptation and have not been verified.

## License

Gladframe is licensed under [AGPL-3.0-only](LICENSE). Dependencies and attributed third-party reference material retain
their respective licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Provider terms apply to generated media.
