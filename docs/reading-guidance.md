# Reading guidance

Gladframe makes full-screen motion graphics, not conventional bottom subtitles. We use published timed-text limits as a baseline, then apply stricter composition limits because the viewer must also understand imagery and motion.

## Rules

`readcheck` enforces these:

- Set the real BCP 47 language in both `<html lang="…">` and the video JSON's `"language"`.
- A reading block may use no more than **3 rendered lines**.
- A frame may show no more than **4 readable lines across 2 reading blocks**. Context labels count if the viewer needs to read them.
- Everything people should read is at least the **smallest text size** (64 px on the 1080 px frame by default).
- Each block stays readable and still for max(minimum, characters ÷ rate) (see below). Text that needs more than **7 seconds** must be shortened or split into sequential phrases: seven seconds is the longest one event may be.
- Decorative texture uses `data-read-ignore` only when understanding it is genuinely unnecessary. Never hide essential copy from the checks.

Within those limits the layout is a design choice. A list or a build-up works as long as it stays within them; past
them, replace earlier text instead of adding to it. Fewer competing messages read faster: a byline, read-time label,
category, quotation, call to action and domain on one screen are six things to read, even if each is short.

## Language profiles

The code lives in `lib/reading.js`. It detects the page language and has a conservative fallback for unknown languages.
Netflix states every reading speed in **characters per second**; its guides dropped words per minute in 2017-2018.
By default Gladframe uses Netflix's **children's** rate: the text is animated, full-screen and read by people scrolling
a feed, and readers of the first Gladframe cuts said they couldn't finish reading.

| Language | Code | Children (default) | Adults | Chars per line | Netflix guide |
| --- | --- | ---: | ---: | ---: | --- |
| Khmer | `km` | 13 | 17 | 35 | None for Khmer; these are the Thai rates, the closest script Netflix covers |
| Thai | `th` | 13 | 17 | 35 | [Thai](https://partnerhelp.netflixstudios.com/hc/en-us/articles/220448308-Thai-Timed-Text-Style-Guide) |
| English | `en` | 17 | 20 | 42 | [English (USA)](https://partnerhelp.netflixstudios.com/hc/en-us/articles/217350977-English-USA-Timed-Text-Style-Guide) |
| Spanish | `es` | 13 | 17 | 42 | [Spanish (Latin America & Spain)](https://partnerhelp.netflixstudios.com/hc/en-us/articles/217349997-Spanish-Latin-America-Spain-Timed-Text-Style-Guide) |
| French | `fr` | 13 | 17 | 42 | [French (France)](https://partnerhelp.netflixstudios.com/hc/en-us/articles/217351577-French-France-Timed-Text-Style-Guide) |
| Portuguese | `pt` | 13 | 17 | 42 | [Portuguese (Brazil)](https://partnerhelp.netflixstudios.com/hc/en-us/articles/215600497-Portuguese-Brazil-Timed-Text-Style-Guide) |
| German | `de` | 13 | 17 | 42 | [German](https://partnerhelp.netflixstudios.com/hc/en-us/articles/217351587-German-Timed-Text-Style-Guide) |
| Vietnamese | `vi` | 13 | 17 | 42 | [Vietnamese](https://partnerhelp.netflixstudios.com/hc/en-us/articles/220447048-Vietnamese-Timed-Text-Style-Guide) |
| Indonesian | `id` | 13 | 17 | 42 | [Indonesian](https://partnerhelp.netflixstudios.com/hc/en-us/articles/216009727-Indonesian-Timed-Text-Style-Guide) |
| Filipino | `fil` (`tl`) | 13 | 17 | 42 | [Filipino](https://partnerhelp.netflixstudios.com/hc/en-us/articles/4480978897939-Filipino-Timed-Text-Style-Guide) |
| Chinese | `zh` | 7 | 9 | 16 | [Chinese (Simplified)](https://partnerhelp.netflixstudios.com/hc/en-us/articles/215986007-Chinese-Simplified-Timed-Text-Style-Guide) |
| Japanese | `ja` | 4 | 4 | 13 | [Japanese](https://partnerhelp.netflixstudios.com/hc/en-us/articles/215767517-Japanese-Timed-Text-Style-Guide): one rate, no separate children's rate |
| Korean | `ko` | 9 | 12 | 16 | [Korean](https://partnerhelp.netflixstudios.com/hc/en-us/articles/216001127-Korean-Timed-Text-Style-Guide) |
| Hindi | `hi` | 18 | 22 | 42 | [Hindi](https://partnerhelp.netflixstudios.com/hc/en-us/articles/115003196707-Hindi-Timed-Text-Style-Guide) |
| Bangla | `bn` | 18 | 22 | 42 | [Bangla](https://partnerhelp.netflixstudios.com/hc/en-us/articles/4483351778963-Bangla-Timed-Text-Style-Guide) |
| Other languages | other | 13 | 17 | 42 | None; the children's and adult rates most of Netflix's guides share |

Checked against the live guides on 2026-09-29. Before that date, Japanese used 7 per second and 16 per line, and Korean used
11 per second. Those are the rates for Netflix's subtitles for deaf and hard-of-hearing viewers (SDH), not its standard
subtitles. Netflix has no guide for Khmer, Burmese or Lao.

Khmer excludes nonspacing marks and subscript consonants from its reading-unit count. Thai's guide says the same:
"tone marks, top and bottom vowels are not counted". Other languages count grapheme clusters, so a base letter and its
combining marks count as one visible unit. Netflix counts half-width Japanese characters, and Latin letters, spaces and
punctuation in Korean, as half a character; Gladframe counts them as one, which errs on the slow side.

## The workspace's own reading speed

**Settings → Reading** in the editor sets the rate for each language (Netflix's children's and adult rates are one
click away), the **minimum time on screen** for any block (default 2.5 s) and the **smallest text size** (default
64 px; a phone shows the frame about a third of its size, and Khmer needs more room than Latin text). They are saved
in `editor/state/settings.json` as `readingCps` (only the rates that differ from the table), `readingMinHold` and
`readingMinTextPx`.
`readcheck`, `readtime`, the editor's meters and timeline, and the assistant's instructions all use them. The command-line
tools read the same file, or `$GLADFRAME_EDITOR_STATE/settings.json` when that variable is set.

The minimum matters as much as the rate. A block is held for max(minimum, characters ÷ rate), so at 13 characters per
second and 2.5 s, any block of 32 characters or fewer is timed by the minimum. Most Khmer lines in the first five videos
are that short: 57 of their 72 blocks. Netflix's own subtitle minimum is 5/6 s. Gladframe's 2.5 s is longer because each
block is a new full-screen layout the eye has to find first. Netflix's
[marketing-assets guide](https://partnerhelp.netflixstudios.com/hc/en-us/articles/115000239632-Timed-Text-Style-Guide-Product-Supplemental-Marketing-Assets)
allows faster reading in social trailers ("current user behavior on social platforms demonstrates high tolerance for
dense subtitles and fast reading speeds"). The adult rate is a reasonable choice for an audience of fluent readers.

## Why the density limits are stricter

Netflix's [general timed-text requirements](https://partnerhelp.netflixstudios.com/hc/en-us/articles/215758617-Timed-Text-Style-Guide-General-Requirements) specify at most two subtitle lines and a maximum seven-second event. The [DCMP Captioning Key](https://dcmp.org/learn/captioningkey/597) also prefers no more than two lines and logical line breaks. Gladframe permits a third line inside a large full-screen focal block, but caps the complete screen at four readable lines so a short supporting label can coexist with it.

## Tools

```sh
node tools/readtime.mjs --lang en --file candidate-lines.txt
node tools/readtime.mjs videos/<slug>
node tools/readcheck.mjs videos/<slug>
```

`readtime` reports `SPLIT/SHORTEN` when a block exceeds its seven-second capacity. `readcheck` measures the actual rendered lines, simultaneous blocks, reading time, spacing, contrast, size and safe zone.
