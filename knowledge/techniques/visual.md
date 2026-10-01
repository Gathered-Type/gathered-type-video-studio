# Technique notes

Historical notes migrated on 2026-09-29. Preserve dates, versions, and evidence; consult the production guide and Settings for current requirements.


How earlier videos solved specific technical problems: what renders the same in headless Chrome, what readcheck
accepts, and which details were easy to get wrong. Look a technique up here once you have decided to use it. This is
not a menu of looks: a new video invents its own from its article (docs/production.md "Creative direction").

New observations go through [capture and curation](../CONTRIBUTING.md); update this guide only when a scoped lesson has supporting evidence.

- `reveal()` / `exitUp()` (in the earlier pages) — masked slide-up text reveals in a `.m` wrapper.
- `show(sel, from, to)` — scene visibility windows set with `tl.set()`; constants `T = {s2: …}` hold scene starts
  (lib/video.js's `T`, `M` and `AT()` do this for editable videos).
- Canvas effects driven purely by `t`: warm dust motes, traffic tail-light bokeh that stops, turns gold and rises
  (walk-by-the-spirit), sunrise with rotating rays (pray-daily).
- Props cut from the cover photo itself (resurrection-of-jesus): the tomb's rolling stone is a CSS disc whose
  background is `og.png` at 2× on a patch of stone wall, rotated by `x / radius` as it rolls, with the lighting
  (`#stone-shade`) on a layer that doesn't rotate. A dark grey copy of the photo on top of the warm one fades out
  for the reveal, and a dark radial over the doorway hides what shouldn't show round the stone's edge.
- Duotone photos in plain CSS (traits-in-a-spouse): a `.duo` box with the light colour as its background, the photo
  on top in `grayscale(1)` with `mix-blend-mode: multiply`, and a layer of the dark colour with `mix-blend-mode:
  lighten` (darks -> dark colour, lights -> light colour). It renders the same in headless Chrome, inside 3D-rotated
  cards too; navy + peach gives mauve/sepia midtones.
- Text on colour slabs (traits-in-a-spouse): one `.ln` per line with its own background, wiped in with `clipPath:
  inset(0% 100% 0% 0%) -> inset(0% 0% 0% 0%)`, then `tl.set(clipPath: 'none')` once landed. Contrast is guaranteed and,
  because the slab itself is opaque, readcheck's "ink pokes out of its box" check covers it (Kantumruy Pro 700 at
  line-height 1.5 with `padding: 0.1em 0.42em 0.16em` passes).
- Page turns (do-you-have-to-confess-to-be-saved, editorial paper): every scene is an opaque `.page`, stacked with
  the first scene on top (`z-index` 50, 40, …), `transform-origin: 0% 50%` and `backface-visibility: hidden`. A turn is
  `rotationY: -96, transformPerspective: 2800` over 0.45 s (`power2.in`: the page swings towards the viewer round its
  left edge and is gone edge-on), a `.shade` gradient darkening the turning page and a `.cast` shadow fading on and off
  the page underneath; hide the old page once it's past 90°. The next page's text rises as the turn ends.
- Highlighter strokes behind Khmer lines: an absolutely positioned `<i class="hl">` before the line's `<span>` (the span
  `position: relative` so it paints on top), sized from the span in `build()` (30-76% of a 1.8 line box in Noto Serif
  Khmer covers the letter bodies) and wiped in with `scaleX`. Keep its colour's alpha under 0.5
  (`rgba(240,106,60,.3)`) so readcheck doesn't treat it as an opaque box the ink pokes out of. Text accents on paper
  need a deeper orange than the brand's: `#a8391c` is 5.6:1 on `#f4ecdf` (`#cf4c28` is 3.9:1).
- A camera tilting up from the ground (why-making-decisions-is-so-hard): the ground is one big div (5080 × 4880, the
  screen area inside it) with `transformPerspective: 1100`, `transformOrigin` at the viewer's feet and `rotationX` 0 → 62°
  on a spring; the sky is a layer behind it. Fade the ground's far edge with a `mask-image` gradient and lay a
  screen-space haze band over the horizon, or perspective squeezes the edge into a hard line. To lower the horizon
  later, move a 2D parent: a `y` on the rotated element is applied inside the perspective and barely moves far points.
  Its asphalt is an SVG `feTurbulence` data URI (three noise layers thresholded with `feColorMatrix`, `stitchTiles`):
  one `baseFrequency` near 1 looks like TV static, ~0.2 like camouflage; 0.34 + 0.95 with steep alpha ramps read as
  gravel next to the cover photo.
- SVG strokes drawing on (`strokeDasharray`/`strokeDashoffset` = the path length): with `stroke-linecap: round` the
  hidden stroke still paints a dot where it will start - fade the path in with the draw.
- A card that flips into a different-sized card: rotate the first to 90° (edge-on), show the second from -90° to 0 at
  its own size and place - the swap hides in the edge-on frame. Colour swaps as canvas circles growing on a `track()`
  spring from the card, behind the DOM (the halftone dots change colour inside the circle).
- Brand-orange circle wipe; freeze look (grayscale + blur on the canvas); ECG line + heartbeat pulses; tear-off
  calendar pages; story-style cards with `n / 7` counter; CTA card, button, finger tap and ripple, reading-progress
  bar filling after the tap.
- Film grain (one static pre-baked noise frame) and a vignette on top.
- Screens that turn into blinds (how-do-i-love-god-more-than-my-entertainment): one set of canvas "posts" plays three
  roles - billboards streaming through a tunnel (`z = near + mod(z0 - travel(t), LEN)`, fading at both ends so the wrap
  never pops; `travel` is a sum of eased flicks on the music's hits, so the scroll surges on the beat), a wall (each
  post springs from its frozen tunnel spot to a grid slot; give each wall post a tunnel angle pointing at its slot, so
  the slam closes in instead of crossing over), and blinds (each post rotated about its own vertical axis, its four
  corners projected and filled as a quad, plus a thin quad for its thickness that catches the light when edge-on).
  Parallel to the image plane a post is exactly an affine billboard, so its icons draw with `setTransform`; only
  turned posts need the quad path. Lessons: a night -> cream crossfade passes through grey - go night -> ember ->
  cream and add the bloom with `globalCompositeOperation = 'lighter'`, never a translucent cream veil; keep the
  flood a beat behind the blinds so light shows through the gaps first; behind dark text on a busy light field, a
  soft cream "pool" radial (0.6-0.75 alpha) keeps orange text above 4.5:1 without hiding the slats at the edges; in a
  held scene, "notifications" (two outer posts lighting up per beat, away from the text) and a light walking behind
  the wall's seams keep a static grid alive.
- Word-level text motion that stays editable (how-do-i-love-god-more-than-my-entertainment): `build()` splits each
  `[data-t]` element's text at the article's zero-width spaces (and spaces) into `display: inline-block` spans, with
  the separators kept as text nodes between them. Khmer stacks never cross a word boundary, so shaping is unchanged;
  `applyData()` resets the text on every editor change and `build()` splits it again (splitting is idempotent, so the
  rebuild after fonts load is fine). Measure words with `getBoundingClientRect()` (a parent `.hlwrap` with
  `position: relative` changes `offsetLeft`'s origin) and scale by the stage's on-screen width, since the editor
  shows the page scaled. Each act gets its own word motion: scroll-snap (yPercent + scaleY stretch + blur, expo.out,
  35 ms stagger), screens flickering on (a few `tl.set` opacity steps per word at hashed times, behind a sweeping
  scanline) and switching off like a tube (clip-path to a line, then to a point, with `brightness()`), and words
  turning to face the viewer (rotationY ±88 -> 0 on a critically damped spring, rippling out from the block's
  centre). While a block is read it creeps up ~0.3 px a frame (`yPercent`, so it never fights a `y` exit) or leans
  in by 2-4 % - readcheck counts both as still. Give `.txt` blocks `padding: 0.3em 0 0.4em` so a clip-path on the
  block holds the Khmer marks. Readcheck's hold starts when every word is still, so keep ripples short (≤ 0.17 s of
  delay across a block) or the last word eats the reading time.
- A room in plain canvas 2D with a real pinhole camera (7-reasons-you-should-pray): world units in metres, one
  `proj(cam, x, y, z)` (`F / (z - cam.z)` px per metre around a fixed vanishing point), the camera's distance on a
  `track()` spring that steps on scene changes, the door leaf a polygon rotated round its hinge, floorboard seams drawn
  as dark lines *after* the additive light spill so they only show where the light falls, and dust motes lit only when
  the ray from a lamp behind the door through the mote passes the gap. Walking through the door needs no cut or
  crossfade: the light beyond the doorway is the ending's own full-frame background drawn in screen space and clipped to
  the doorway rectangle, so once the doorway covers the frame the picture already *is* the ending (fade the room's
  bloom, vignette and grain by distance; a dark/cream crossfade turned the passing door grey). Two gotchas: with a
  horizon at y 1275 the doorway climbs into the text zone as the camera nears, so plan the path in px per metre
  (door top = horizon − (door height − eye height) × px/m) against where the text sits; and send text off before the
  push-through, or the growing doorway lights up behind half-faded words.
- Particles that become real Khmer words (treasuring-gods-word): after the fonts load, `build()` draws the DOM line's
  text into an offscreen canvas with the element's computed font, centred on its `offsetLeft/Top` chain up to the
  stage (layout positions, unaffected by the editor's scaling or GSAP transforms) and with the baseline at
  `top + (lineHeight − (fontBoundingBoxAscent + fontBoundingBoxDescent)) / 2 + fontBoundingBoxAscent` - where CSS puts
  it - then samples the alpha every 5 px (~1100 points for a 158 px Koulen line). Sorting both the stars and the
  points by x before pairing makes the stars fall like rain instead of criss-crossing. They land within 0.1 s of each
  other on the music's hit, the DOM text fades in over 0.25 s on top (canvas below the text, so readcheck sees real
  text) and the particles fade out beneath it; at the scene's exit they reappear at their glyph points and drift
  away, so the words seem to dissolve back into light. Shaping matches because canvas and CSS use the same engine.
- Text revealed by a moving spark with `clip-path` still counts as visible to readcheck (it reads opacity, not the
  clip): pair the clip tween with a 0.06 s opacity switch at the same moment, or the unwritten lines add to the
  screen-density count and fail contrast (1:1) while clipped.
- A camera that follows a falling object from the sky into a photo: draw the world in canvas with one `cam(t)` offset
  (sky, sun, palms, then the article's cover photo far below the horizon), move the DOM text block that belongs to
  the sky with a GSAP `y` tween using the same ease function and duration, and give the falling drop a screen-space
  path of its own so it stays in view while the background rushes up. The photo's black background meets the dark
  ground, and a gradient over its top 300 px hides the blurred lamp in the stock photo's corner.
