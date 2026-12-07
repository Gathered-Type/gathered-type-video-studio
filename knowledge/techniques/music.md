# Music direction, measurement, and editing

Production instructions and dated listening observations migrated from README step 4 on 2026-09-29. Keep measured results tied to their tested model and takes. Settings controls the default production feel and take count; historical experiments asking for more takes do not override that default. Start with [music lessons](../README.md#music) and the [production workflow](../../docs/production.md#workflow-in-detail).


The opening prototype establishes the story first. For the full composition, choose music that supports its
planned tension and payoff, then align key visual actions with the measured cut. Use contrast and purposeful
sound accents at the important events; the visual message must still work muted.

Music comes from **Google Lyria 3.5** through the Gemini API (`tools/lyria.py`). It returns 44.1 kHz stereo with a
SynthID watermark; metadata is saved as `audio/music_<tag>.lyria.json`.

- Write the plan in `project.json`'s `"music"` with Google's **detailed-structure prompt**: length and BPM up front, a style
  paragraph (genre, mood, instruments, production), then `[m:ss - m:ss] Section: description. Intensity: n/10.`
  lines and "Instrumental only, no vocals." (`build_prompt()` does the formatting). There is no negative prompt,
  seed or BPM field. English only; never name artists or songs.
- **Lyria writes in 4-bar phrases** (16 beats: 12 s at 80 BPM, 10.7 s at 90, 8 s at 120) and puts its real changes
  (blooms, drops, cymbal lifts) on phrase boundaries, whatever the timestamps say — its text plan repeats your
  timestamps, the audio doesn't. pray-daily's first four takes (80 BPM) asked for a 0:09 dawn: every one bloomed at
  0:12. So **put section changes on phrase boundaries** for the tempo you choose; a change lands more reliably when
  the bar before it prepares it (a swell, a fill, a breath). To move a change onto a scene, trim the start of the
  take or drop or repeat a bar (below): pray-daily started one bar in, so its 9 s dawn got the 12 s bloom.
- **What it honours:** usually the BPM, exactly (all 8 pray-daily takes measured 80.0; one take asked for 82 came at
  90, and 7-reasons-you-should-pray's one take asked for 96 came at 75 - its 4-bar sections were 12.8 s, and
  analyze_music reported the 150 BPM eighth-note grid, so check the section lengths before trusting either grid; a
  faster grid shortens every scene measured in beats, so re-time and re-run readcheck; how-do-i-love-god-more-than-my-
  entertainment's take asked for 120 came at 125, and its syncopated hits made analyze_music fit a 0.96 s grid anchored
  1.5 beats off the downbeat - the section starts, which Lyria marks with a drop-out or a pickup hit, gave the real
  downbeat), the overall arc and
  the instrument palette. **What it ignores:** the key (asked D major, got F/C/A♭ areas) and the length (asked 34–36 s, got
  52–67 s — trim it; one take ended itself at 31 s). Don't rely on a "final chord" landing on time; fade instead.
- `"reference_image": true` also sends `og.png` as a **mood reference image** (Lyria reads up to 10 images). It works, but it didn't follow the phrase plan better than text alone.
- **One take by default** (~30 s, $0.08; our preference - quiet intros are already re-rolled automatically). Generate
  more (`--n 3`, in parallel; the editor's Settings → Music sets how many Generate
  makes) when it doesn't fit the storyboard or you want a choice. Look at each with `tools/analyze_music.py <take>
  --png sheet.png`: the loudness envelope, the beat grid (`onset_k = phase + k * period`), the per-bar harmony table
  and a spectrogram with a line at every bar — risers are bright diagonals, blooms a sudden change of texture at a
  bar line. Stack the PNGs to pick the take whose structure fits.
  (Busy eighth notes can make a double-time grid win; use the half-time grid it also prints.)
- Then either **trim** it (`"offset"` in project.json) or **edit whole bars** (`"segments": [[a, b], …]`): drop
  a bar whose `sim(prev)` is ~1 (a repeated bar), repeat a bar whose harmony joins itself. Cut ~20 ms before
  onsets; mixlib adds 8 ms fades at each splice.
- Take the cut's beat grid from the **whole take**, shifted by where the cut starts (phase − offset, or − the first
  segment's start), and put it in the JSON block's `"beat"`; the editor's **Use** and **Apply the cut** do all of this
  on the server (so it finishes if the browser closes) and measure the cut too, only to report how many of its onsets
  sit on that grid. Then put scene starts and the key moves on beats (half-beats are fine for fast sequences).
- **Check the cut's grid against its onsets after the bloom.** A cut that keeps only a short intro can fit the
  intro's slightly rushed piano instead of the whole piece: resurrection-of-jesus's cut measured 0.7145 s/beat,
  which put onsets at 17-29 s 0.1-0.16 s late, while the full take's grid shifted by the offset (0.05 + n × 0.7198)
  hit every onset in the cut within ~60 ms. Use whichever fits the later onsets (they carry the cards and the tap).
  (Since 2026-09-28 the editor always uses the take's grid - pray-daily's take h: 28 of 30 onsets of the cut within 50 ms.)
- **Lyria 3.5** (Gemini API key: `GEMINI_API_KEY` or `GOOGLE_GEMINI_API_KEY`; `tools/lyria.py` uses it automatically):
  - **Output and API quirks:**
    - MP3 192 kbps only in practice (asking for WAV returns HTTP 400).
    - It returns no section plan, so always measure with `analyze_music.py`.
    - It ignores the length (36 s asked, 36–118 s returned).
    - Its filter sometimes blocks a harmless prompt; `music()` retries.
  - **Be concrete about the sound** (measured on 13 takes, 2026-09-28). A prompt made of production adjectives
    ("modern cinematic underscore… soft string pads… clean, warm, high-quality production… a clear, steady pulse…
    quiet ticking pulse… soft kick") sounded "MIDI": machine-tight timing (2–3 ms off the grid), a pad-wide stereo
    image and a literal click track in the intro. What made takes sound played (6–18 ms human timing, natural
    stereo, separate note attacks) was concreteness:
    - name the players and instruments, or the actual sounds of an electronic palette;
    - describe the room or the production, and how it's recorded;
    - describe the performance ("dynamics that rise and fall with the players, human timing that breathes slightly
      around the pulse");
    - give the pulse to an instrument rather than asking for a ticking pulse.
    One synth bass among real players didn't make a take sound MIDI. For an all-acoustic direction, one short
    exclusion ("no synthesizers, pads or drum machines") helped. The timestamps and Intensity lines are as loose as
    prose; counting bars ("on the fifth bar the group opens up") also works.
  - **The cost of organic prompts:**
    - Tempo can land a couple of BPM off what was asked (often 82 for 80).
    - Takes start 0.05–2.8 s late: digital silence or a breath before the first sound, which the edit trims.
    - Blooms land 0.2–1 s late.

    So generate 3–4 takes and measure. `experiments/music-compare/build.py` makes a labelled listening video of takes.
  - **Quiet intros kill a short** (by ear, 2026-09-28). In round 1, 4 of 13 takes spent 8–12 s near-silent or
    swelling before the music really started, including both takes of our old prompt:
    - Open the first section with "Starts right away on the first beat, clearly audible from the very first
      second: no silence, no fade-in, no quiet ambient intro." and give it Intensity 4/10. That cut quiet intros
      to 2 of 12.
    - `music()` measures every take with `presence()`: the silence before the first sound (trimmed, saved as
      `lead`), then how long the music takes to come within 12 dB of its 0:12–0:24 level. When that ramp is over
      1 s it re-rolls, up to 3 generations, keeping the best. The good takes all ramp in 0.6 s or less; the ones
      that sounded too quiet took 8–12 s.
    - Pass `max_ramp=None` for a video that really wants a quiet opening.
  - **Don't write "live", "recorded to tape", "tape hiss" or "vinyl"**: Lyria turns them into scratchy noise. Say
    "close-miked" and name the detail you want to hear ("the soft felt hammers", "the bow on the strings") instead.
  - **Compose from the article:** invent a music direction from its mood, message and the motion concept. Settings →
    Music → Production feel sets the workspace vocabulary: **Modern** (default), **Timeless**, or **Traditional**.
    Modern favours current production, rhythmic pulse, tasteful drums/percussion when the tone allows, modern low end,
    and a considered acoustic/electronic blend; it explicitly avoids falling back to solo piano or a sustained string
    bed unless the article truly calls for them. The article still determines the emotional tone. The Music
    panel can fill a prompt from `tools/music_styles.json` when a user explicitly wants a preset, but the assistant's
    default build prompt does not consult the library or compare recent videos. `"style_id": "custom"` is valid.
    What earlier prompts produced is in [case studies](../case-studies/videos.md): history, not presets.
  - The cover image as a mood reference (`"reference_image"`) stays **off by default**: in the pray-daily test it
    didn't follow the phrase plan better than text alone, and the covers are stock photos whose mood is often more
    generic than the article's. The written style, chosen from the article, is the more specific signal.
- ElevenLabs (`tools/eleven.py music()`, composition plans) is the fallback; it also shifted its sections by
  up to 3 s (walk-by-the-spirit's stop landed late), so the same measure-then-edit method applies.
