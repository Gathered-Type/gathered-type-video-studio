# Customizing Gladframe

Gladframe starts with a neutral brand and writing defaults. Personalize the workspace for your organization,
publication and audience in **Settings**.

## Workspace settings

Run `npm run editor`, then open **Settings**:

- **Brand:** set the organization name, article host and export prefix; upload your logo and mark.
- **Writing:** set the perspective and audience, including a separate audience for introductory articles when needed.
  A video's `project.json` `brief` can override the audience, perspective and notes.
- **Reading:** set reading rates by language, minimum hold time and minimum text size. See [reading guidance](reading-guidance.md).
- **Fonts:** choose permitted Google Fonts, upload licensed local fonts and save font pairs. See [font setup](../lib/fonts/README.md).
- **Music:** choose the production feel and number of generated takes.
- **Assistant and API keys:** choose your provider and configure your own credentials. See [first-run setup](GETTING_STARTED.md).

Preferences live in `editor/state/settings.json`, which is ignored by Git. Logos are written to `lib/brand/`
and affect every composition using those slots. Back up your custom logos before updating your checkout.
The committed logos are Gladframe placeholders; use your own brand for production exports.

## Local projects and assets

New projects live in `videos/<slug>/` and are ignored by Git. Only `videos/welcome/` is included in the public source.
The welcome demo uses original text, local GSAP and the Gladframe mark; it is silent and uses the bundled OFL-licensed Noto Sans font.

Generated media, credentials, editor chats and custom fonts stay local. Share projects separately when you have
permission to redistribute their articles, imagery, audio and fonts. Keep licensed sound effects in the local
library; see [the sound library guide](../library/sfx/local/README.md).

## Updating

Stop the editor, then update your branch and dependencies:

```bash
git pull --ff-only
npm ci
npm run setup
npm run editor
```

Setup preserves `.env` and editor preferences. Resolve any local source changes before pulling.
