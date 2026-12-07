# Custom fonts

Put font files here (.ttf, .otf, .woff or .woff2), or add them in the editor's Settings → Fonts. The family name,
weights, style and the languages a font covers are read from the file itself; `node tools/fonts.mjs` lists them and
writes `fonts.css`, which a video loads with:

```html
<link rel="stylesheet" href="../../lib/fonts/fonts.css">
```

Settings → Fonts turns each font on or off per language, next to the Google Fonts that cover it. readcheck fails text
set in a font that isn't turned on for the video's language, or in one that didn't load.

The font files and `fonts.css` are git-ignored, because many font licences don't allow publishing them. To share a
font whose licence allows it (the SIL Open Font License does), add it with `git add -f lib/fonts/<file>` and commit
`fonts.css` the same way.
