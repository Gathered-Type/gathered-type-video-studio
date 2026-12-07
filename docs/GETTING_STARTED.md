# Run Gladframe locally

Install Gladframe, connect your own AI services, and make your first editable video.
You can open the editor and explore the welcome demo before adding any API keys.

## What you need

The tested setup is **macOS**. Install these tools first:

| Tool | What it does | Install |
|---|---|---|
| Git | Downloads and updates Gladframe | [Git downloads](https://git-scm.com/downloads) |
| Node.js 22.12 or newer, with npm | Runs the editor and rendering tools | [Node.js downloads](https://nodejs.org/en/download) |
| Python 3 | Runs music and audio tools | [Python downloads](https://www.python.org/downloads/) |
| Google Chrome | Fetches articles, previews scenes, and renders video frames | [Google Chrome](https://www.google.com/chrome/) |
| FFmpeg, including ffprobe | Cuts and mixes audio, then encodes video | [FFmpeg downloads](https://ffmpeg.org/download.html) |

If you already use [Homebrew](https://brew.sh/) on macOS, you can install the command-line tools with:

```bash
brew install git node python ffmpeg
```

Install Google Chrome separately. You do not need Docker, a database, or the public website's dependencies.
The Python dependency, NumPy, is installed by the setup command below.

## Install and open the editor

Open Terminal and run:

```bash
git clone https://github.com/Gathered-Type/gathered-type-video-studio.git
cd gathered-type-video-studio
npm ci
npm run setup
npm run editor
```

`npm run setup` creates the local Python environment (`.venv`), installs NumPy, and creates a blank `.env`.
Rerunning it preserves your existing keys and preferences. Its final check lists any missing tools or services;
missing keys do not prevent you from opening the editor.

Open [localhost:3351](http://localhost:3351) in your browser. Keep Terminal running while you work.
Press **Ctrl-C** in Terminal to stop the editor. To open it again:

```bash
cd gathered-type-video-studio
npm run editor
```

Open **welcome** to explore its preview, timeline and editable text. This original demo is intentionally silent
and needs no API keys, external font downloads or generated assets.

## Connect your own AI services

Gladframe is open-source software. **Bring your own Claude subscription or OpenRouter API key for the assistant,
plus a Google Gemini API key for music.** We use **Claude Opus 5.5** for the assistant.
Your AI provider charges you directly; installing Gladframe does not include a subscription, API credits, or music generation.

| Service | Needed for | Required? |
|---|---|---|
| Claude Code signed in with your Claude subscription | AI builds and revises the editable video using Opus | Choose Claude Code **or** OpenRouter |
| OpenRouter API key (`OPENROUTER_API_KEY`) | AI assistant through OpenRouter; default model: `anthropic/claude-opus-5.5` | Choose OpenRouter **or** Claude Code |
| Google Gemini API key (`GEMINI_API_KEY`) | Music with Google Lyria 3.5 | Yes, for generated music |
| fal.ai key (`FAL_AI_API_KEY`) | Generated sound effects | Optional |
| ElevenLabs key (`ELEVENLABS_API_KEY`) | Sound effects and clean subtitle transcription | Optional |

You do not need both assistant options or both sound-effect providers.

### 1. Choose an assistant

**Already have a Claude subscription? Use Claude Code.**

Install the **Claude Code CLI** using [Anthropic's installation guide](https://code.claude.com/docs/en/setup),
then run `claude` in Terminal and complete its sign-in prompts. The Claude desktop app alone does not install the CLI.
Use an account that includes Claude Code access; the free Claude account does not include it.

```bash
claude --version
claude
```

After signing in, exit the Claude session, restart the Gladframe editor, and open **Settings → Assistant**.
Choose **Claude Code** and **Opus**. New workspaces default to Opus; you can change the model later.
Claude Code uses your own subscription and its usage limits.

**Prefer an API key? Use OpenRouter.**

1. Create an [OpenRouter account](https://openrouter.ai/).
2. Add [credits](https://openrouter.ai/settings/credits) for the paid model.
3. Create an [OpenRouter API key](https://openrouter.ai/settings/keys).
4. In Gladframe, open **Settings → API keys**, paste it into **OpenRouter**, and click **Save**.
5. In **Settings → Assistant**, select **OpenRouter**. The default model is `anthropic/claude-opus-5.5`.

OpenRouter bills API usage against your credits. See its [getting-started and billing guidance](https://openrouter.ai/docs/faq).

### 2. Add your Gemini key for music

1. Open [Google AI Studio's API key page](https://aistudio.google.com/apikey).
2. Create or select a Google Cloud project and create a key for it.
3. Enable billing for that same project. Follow [Google's Gemini API billing guide](https://ai.google.dev/gemini-api/docs/billing);
   if your account uses prepay billing, add credits.
4. In Gladframe, open **Settings → API keys**, paste the key into **Google Gemini**, and click **Save**.

Gladframe generates music with [Lyria 3.5 through the Gemini API](https://ai.google.dev/gemini-api/docs/music-generation).
A Gemini chat subscription does not replace the API key and its project's billing setup.

### 3. Skip sound-effect keys for your first video, or add one

For generated effects, add a [fal.ai key](https://fal.ai/dashboard/keys) or an
[ElevenLabs key](https://elevenlabs.io/app/settings/api-keys) in **Settings → API keys**.
Your provider account needs access and funds for the selected sound-effect model.
When both keys are present, fal.ai is used by default.

Keys entered in Settings are stored in the local, git-ignored `.env` file. Settings shows whether a key is set,
without returning its value to the browser. You can also edit `.env` yourself; put one `NAME=value` on each line.
Environment variables override the matching values in `.env`.

## Check your setup

In a second Terminal window, from the Gladframe folder, run:

```bash
npm run doctor
```

The check lists Node, Python, NumPy, Chrome, FFmpeg, the selected assistant, and whether keys are present.
Each missing item includes a next step. Optional sound effects do not block the check.
It does not print key values, contact the AI providers, or generate paid assets.
An `OK` key status confirms local configuration, not billing, credits, or model access.
The command exits with a nonzero status when a required item for the full workflow is missing.

## Use the Getting started guide

When you first open **Videos** in a browser tab, choose what you want to do. The guide can walk you through subtitling a recording, making a video from an article, exploring the sample, or setting up your workspace. Saved video projects also appear as an option when available. The guide explains the next step and opens the matching tool.

Close the guide with **×** or **Escape**. Choose **Getting started** on Videos to reopen it. To change whether it opens automatically in new tabs, use **Settings → Getting started** or the checkbox in the guide. Direct links to existing projects open straight into the project.

## Make your first video

1. In **Settings → Brand**, set your organization name, article host, logos and export prefix. Gladframe is the default brand; the article host starts blank.
2. In **Settings → Writing**, choose your audience and perspective. The defaults target readers interested in the article topic;
   customize them for your publication. See [customization](CUSTOMIZING.md).
3. Click **New video**, paste the full address of a public article, and click **Fetch the article**.
4. Choose your assistant. For a first run without sound-effect keys, add the note: **“Skip generated sound effects.”**
5. Click **Build it with the assistant**. This authorizes assistant usage and generated music, which use your provider account.
6. Review the editable preview. Adjust text and timing yourself, or ask the assistant for changes.
7. Run **Checks**, then make a **draft** in **Render**. Review the draft before rendering the final video.

The assistant stops before the final render. The final export goes to
`~/Movies/<export-prefix>-<video-name>/`; the composition and its assets remain in `videos/<video-name>/`.
The editor's cost display tracks paid generation. See the [cost notes](../README.md#make-a-video)
for how estimates, subscription usage, and billed calls differ.

## Subtitle a video

1. On the editor home screen, open **Subtitles** and upload your video.
2. Choose the language the speaker uses. Choose **Khmer** for Khmer speech, or **Auto-detect** when you are
   unsure. Choose a caption mode and a style, then generate the subtitles. Keep the editor running during setup and rendering.
3. Play the captioned video and check it against the audio. You can correct spelling and word times,
   insert a missing word or remove an extra one. Render again to apply your edits or try another style.
4. Download **MP4** for a video with visible captions, or **SRT** to upload a separate subtitle track.
   You can reopen the project from **Subtitles** to make another export.

Gladframe generates captions in the spoken language and keeps each cue on the original video timeline.
Uploads and exports are stored under the editor's local state directory (`editor/state/subtitles/` by default).

- **Standard** transcribes locally. Selecting **Khmer** uses a dedicated 60 MB speech model with estimated word times. **Auto-detect** and the other languages use multilingual Whisper (about 1.6 GB on Apple Silicon).
- **Pauses only (local)** adds Silero speech detection. Captions clear between speech intervals or retained words separated by at least 0.6 seconds. The first run downloads the detector and its runtime. [Silero VAD](https://github.com/snakers4/silero-vad)
- **Clean captions (ElevenLabs)** also asks Scribe to omit fillers and false starts. Add an ElevenLabs key with Speech to Text access under **Settings → API keys**. Choosing **Generate with ElevenLabs** sends the extracted audio to the provider and uses your account’s credits. Re-rendering the same transcript after an edit or style change runs locally. Khmer is supported. [Scribe transcription options](https://elevenlabs.io/docs/api-reference/speech-to-text/convert) · [Supported languages](https://elevenlabs.io/docs/overview/capabilities/speech-to-text)

During playback, select **Go to current word** to jump to its timed row. You can hide that occurrence as a filler or keep an occurrence that matches a saved phrase. To reuse a rule across videos, add the word or phrase under **Filler phrases**. **Suggested fillers** shows candidates found in this transcript and how often each occurs. Save a suggestion to apply it to that language. Render again to update the MP4 and SRT. Words you hide stay in the timed transcript so you can restore them.

Check the transcript against the recording, especially for names and speech that switches between languages.

For batch work, run the same pipeline from the repository root.

```bash
python3 tools/subtitles.py talk.mp4 --setup-if-needed --language km --caption-mode pauses --style karaoke --output-dir captions
```

The output directory contains `output.mp4`, `output.srt` and `output.words.json`. To render a corrected
transcript, pass `--words captions/output.words.json` and a new output directory. The CLI reuses the saved caption mode. For hosted transcription of a new video, use `--caption-mode clean`. If you already have a
compatible Whisper model, set `SUBTLE_MODEL` to its local directory before starting the editor or CLI.
This override applies to either local mode, including Khmer.

For batch filtering, pass `--filler-library fillers.json` with language-specific entries such as `{"en": ["um", "you know"]}`. Re-rendering a timing file reuses its saved phrases and per-word overrides unless you supply a new library.

Gladframe adapts Subtle's MIT-licensed transcription helpers and presets, and renders captions with Chrome and FFmpeg. [Subtle source and notices](https://github.com/0xpratzyy/subtle/tree/49a5c05558f2fd8e25a4acaa1783dba11536d0ec)

iAny (E-KHMER Technology) trained the dedicated Khmer model with speech data from DDD-Cambodia and iAny contributors.
Gladframe downloads the original quantized weights under CC BY-SA 4.0. [Model card and attribution](https://huggingface.co/sengtha/whisper-base-khmer/tree/d7da9b014bec98f34074c627ee4a75421460148c) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

## Troubleshooting

| What you see | What to do |
|---|---|
| `npm: command not found` or unsupported Node version | Install Node.js 22.12 or newer, reopen Terminal, and check `node --version` and `npm --version`. |
| `python3` not found, or `.venv/bin/python` missing | Install Python 3, then rerun `npm run setup`. On Linux, the distribution's `python3-venv` package may also be needed. |
| `No module named numpy` | Run `npm run setup` from the repository folder. It installs into the `.venv` used by the editor. |
| Chrome not found | Install Google Chrome. For another location, set `CHROME_PATH` as shown below before launching the editor. |
| `ffmpeg` or `ffprobe` not found | Install FFmpeg and reopen Terminal. On macOS: `brew install ffmpeg`. |
| Claude Code is installed but not signed in | Run `claude`, complete sign-in, then restart Gladframe. Or choose OpenRouter and add its key. |
| Assistant key is set but generation is refused | Check OpenRouter credits, key limits, and access to the selected model; or check your Claude account's access and usage limits. |
| Gemini music returns a billing, quota, or permission error | Confirm the key's project has billing enabled, available credits if required, and Lyria model access. Check the job log for the provider's response. |
| API keys are missing even after adding them | Use **Settings → API keys** and click **Save**. If you changed an exported environment variable, restart the editor from that Terminal. |
| `EADDRINUSE` for port 3351 | Another editor may already be running. Open it, stop that process, or choose another port with `PORT=3352 npm run editor`. |
| The welcome demo has no sound | It is intentionally silent so you can explore without provider credentials. New projects use your own audio or generated music. |

For a nonstandard Chrome location, export the path to the **executable**, not just the application folder:

```bash
export CHROME_PATH="/path/to/chrome-executable"
npm run doctor
npm run editor
```

`CHROME_PATH` must be exported in the Terminal that launches the editor; putting it only in `.env` does not configure the Node rendering tools.

## Platform notes and advanced setup

macOS is the tested first-run path. Native Windows is not supported by this workflow: the tools use Unix shell scripts,
`.venv/bin/python`, and macOS-style Trash behavior. Linux or WSL requires adaptation, including zsh, Python's venv support,
an exported `CHROME_PATH`, and review of Trash/export behavior; a clean Linux/WSL install has not been verified.

The optional Claude skill shortcut is for people who want to create videos from Claude Code outside the editor.
It is not needed for the editor, and it uses the configured brand and source language. See [the skill](../.claude/skills/gladframe-video/SKILL.md).
See the [manual workflow](../README.md#command-line-workflow) and [production guide](production.md) after your first successful editor run.
