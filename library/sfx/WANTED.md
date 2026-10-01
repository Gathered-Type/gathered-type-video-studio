# Sound-effect library: wanted list

The starter library we're building (78 sounds, 35 marked ★ for the first batch). It's organised around the story
pattern in the main README (hook, tension, turn, tease, call to action). Tick a box when the sound is in the library.

- **Name** is what a video's `index.html` uses: `cue('page-turn', t, gain)`.
- **Source**:
  - **AH**: download from AudioHero (real recordings). Click the search link, audition, download the WAV into
    `library/sfx/local/inbox/`, and note the track URL (`https://download.audiohero.com/track/<id>`).
  - **AI**: generate on fal (`tools/sfx.py`) with the model in the **AI stand-in** column. That model is also what
    an AH sound uses until a recording is in. ✓ means it won a labelled listening test (`experiments/sfx-compare`,
    rounds 1–4; "tie" = no audible difference); "guess" follows the rule in the README (step 7, "Which model for which
    sound").
  - **Either**: audition both and keep the better one.
- Claude files each download into the library: it trims to the chosen take, measures the loudest point and level,
  and adds tags, source and licence to the index.
  - The files stay untracked (single-user licence, no transfers); only the index and empty folder structure are committed.
  - They may only be used in new videos while the subscription is active.
- Prefer takes marked "close", "dry" or "single" for Foley, and long takes (30 s or more) for ambiences. Several
  takes in one file is fine: the import step lets us pick one.

**Avoid:**
- Buddhist temple gongs, singing bowls and chanting: in Cambodia they read as Buddhist ritual.
- Anything with voices or speech: foreign-language voices clash with the Khmer text.
- Laugh tracks, cartoon or comedy sounds, and gunfire or violence.


## Paper & books (Scripture, articles, journaling)

| | Name | Sound | Use | Search (AudioHero) | Source | AI stand-in |
|---|---|---|---|---|---|---|
| [x] | ★ `page-turn` | Single page turn, thin paper | Bible/article pages | [`page turn thin paper`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=page%20turn%20thin%20paper) | AH | MMAudio ✓ |
| [x] | ★ `page-flip` | Book page flip, quick | a list advancing | [`book page flip`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=book%20page%20flip) | AH | MMAudio ✓ |
| [x] | ★ `calendar-tear` | Calendar page tear | routine, days passing | [`paper tear calendar`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=paper%20tear%20calendar) | AH | MMAudio ✓ |
| [x] | ★ `paper-slide` | Paper slide on table | cards sliding in | [`paper slide table`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=paper%20slide%20table) | AH | ElevenLabs ✓ |
| [ ] | `book-close` | Book close, soft | ending a scene | [`book close soft`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=book%20close%20soft) | AH | ElevenLabs ✓ |
| [ ] | `book-open` | Book open | opening a verse | [`book open`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=book%20open) | AH | ElevenLabs (guess) |
| [ ] | `book-riffle` | Book riffle (fast flip-through) | "7 ways", lists | [`book riffle`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=book%20riffle) | AH | MMAudio (guess) |
| [ ] | `pen-writing` | Pen writing on paper | prayer journal | [`pen writing paper`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=pen%20writing%20paper) | AH | MMAudio (guess) |
| [ ] | `paper-crumple` | Paper crumple | regret, starting over | [`paper crumple`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=paper%20crumple) | AH | MMAudio (guess) |
| [ ] | `notebook-tear` | Notebook page tear-out | "tear up the old list" | [`notebook page tear`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=notebook%20page%20tear) | AH | MMAudio (guess) |

## UI & phone (the call to action)

| | Name | Sound | Use | Search (AudioHero) | Source | AI stand-in |
|---|---|---|---|---|---|---|
| [x] | ★ `tap-soft` | Soft button tap | "Read the article" tap | [`ui click soft`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=ui%20click%20soft) | Either | ElevenLabs ✓ |
| [x] | ★ `screen-tap` | Phone screen tap | the finger tap | [`touchscreen tap`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=touchscreen%20tap) | AH | ElevenLabs (guess) |
| [x] | ★ `notify-ding` | Gentle notification ding | a reminder, "time to pray" | [`notification soft chime`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=notification%20soft%20chime) | Either | ElevenLabs ✓ |
| [x] | ★ `swipe` | Swipe | story-card swipes | [`swipe ui`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=swipe%20ui) | Either | ElevenLabs ✓ |
| [ ] | `phone-typing` | Phone typing | searching, messaging | [`phone typing`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=phone%20typing) | AH | either (guess) |
| [ ] | `keyboard-typing` | Keyboard typing | work, busyness | [`keyboard typing`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=keyboard%20typing) | AH | either ✓ (tie) |
| [ ] | `switch-click` | Toggle / switch click | small UI moments | [`switch click`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=switch%20click) | AH | MMAudio (guess) |
| [ ] | `scroll-ticks` | Scroll ticks | scrolling a feed | `scroll tick` (optional: [search](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=scroll%20tick)) | AI | ElevenLabs (guess) |

## Transitions (designed sounds - AI is good here)

| | Name | Sound | Use | Search (AudioHero) | Source | AI stand-in |
|---|---|---|---|---|---|---|
| [x] | ★ `whoosh-short` | Short soft whoosh | scene changes | [`whoosh soft short`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=whoosh%20soft%20short) | Either | ElevenLabs ✓ |
| [x] | ★ `whoosh-long` | Airy whoosh, long | the big wipe | [`whoosh air long`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=whoosh%20air%20long) | Either | ElevenLabs ✓ |
| [x] | ★ `riser` | Riser, 2-3 s | build into a reveal | `riser` (optional: [search](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=riser)) | AI | ElevenLabs ✓ |
| [x] | ★ `impact-soft` | Deep soft impact | a key word lands | [`boom soft impact`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=boom%20soft%20impact) | Either | ElevenLabs ✓ |
| [x] | ★ `swell-sunrise` | Sunrise swell / bloom | the turn, hope | `swell shimmer` (optional: [search](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=swell%20shimmer)) | AI | ElevenLabs ✓ |
| [ ] | `reverse-cymbal` | Reverse cymbal | into a hit | [`reverse cymbal`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=reverse%20cymbal) | AH | ElevenLabs (guess) |
| [ ] | `sub-drop` | Sub drop | a freeze, silence | `sub drop` (optional: [search](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=sub%20drop)) | AI | ElevenLabs (guess) |
| [ ] | `downer` | Downer / swell out | an ending | `downer` (optional: [search](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=downer)) | AI | ElevenLabs (guess) |
| [ ] | `air-puff` | Air puff | small pops | [`air puff`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=air%20puff) | AH | ElevenLabs (guess) |
| [ ] | `swish-card` | Soft card swish | cards, chips | [`swish`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=swish) | Either | ElevenLabs (guess) |

## Time & routine (tension scenes)

| | Name | Sound | Use | Search (AudioHero) | Source | AI stand-in |
|---|---|---|---|---|---|---|
| [x] | ★ `clock-tick` | Clock tick, single | beats, repetition | [`clock tick single`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=clock%20tick%20single) | AH | MMAudio ✓ |
| [x] | ★ `clock-ticking` | Clock ticking, 10 s | waiting, routine | [`clock ticking`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=clock%20ticking) | AH | MMAudio (guess) |
| [x] | ★ `alarm-bell` | Alarm clock ring | the morning grind | [`alarm clock bell`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=alarm%20clock%20bell) | AH | ElevenLabs (guess) |
| [x] | ★ `phone-alarm` | Phone alarm | modern morning | [`phone alarm`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=phone%20alarm) | AH | ElevenLabs (guess) |
| [ ] | `watch-tick` | Wristwatch tick (close) | tension | [`watch tick close`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=watch%20tick%20close) | AH | MMAudio (guess) |
| [ ] | `door-close` | Door close | leaving, alone | [`door close interior`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=door%20close%20interior) | AH | ElevenLabs (guess) |
| [ ] | `keys-jingle` | Keys jingle | leaving for work | [`keys jingle`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=keys%20jingle) | AH | either ✓ (tie) |
| [ ] | `kettle` | Kettle whistle / pour | morning routine | [`kettle`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=kettle) | AH | ElevenLabs (guess) |

## Morning & nature (hope, peace, creation)

| | Name | Sound | Use | Search (AudioHero) | Source | AI stand-in |
|---|---|---|---|---|---|---|
| [x] | ★ `birds-dawn` | Dawn bird chorus | sunrise scenes | [`birds dawn chorus`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=birds%20dawn%20chorus) | AH | MMAudio ✓ |
| [x] | ★ `bird-single` | Single birdsong | a quiet moment | [`bird chirp single`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=bird%20chirp%20single) | AH | MMAudio ✓ |
| [x] | ★ `rooster` | Rooster | countryside morning | [`rooster`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=rooster) | AH | ElevenLabs ✓ |
| [x] | ★ `wind-gentle` | Soft wind | open spaces, the Spirit | [`wind gentle`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=wind%20gentle) | AH | MMAudio ✓ |
| [x] | ★ `rain-light` | Light rain | reflection | [`rain light`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=rain%20light) | AH | ElevenLabs ✓ |
| [x] | ★ `rain-tin-roof` | Rain on tin roof | a Cambodian home | [`rain tin roof`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=rain%20tin%20roof) | AH | ElevenLabs ✓ |
| [ ] | `thunder-distant` | Distant thunder | storm, trial | [`thunder distant`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=thunder%20distant) | AH | ElevenLabs (guess) |
| [ ] | `crickets-night` | Crickets at night | night prayer | [`crickets night`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=crickets%20night) | AH | MMAudio ✓ |
| [ ] | `stream` | Stream / water | rest, "still waters" | [`stream water gentle`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=stream%20water%20gentle) | AH | ElevenLabs ✓ |
| [ ] | `waves-soft` | Soft ocean waves | vastness | [`waves gentle`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=waves%20gentle) | AH | ElevenLabs (guess) |
| [ ] | `leaves-rustle` | Leaves rustle | a walk, a garden | [`leaves rustle`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=leaves%20rustle) | AH | MMAudio (guess) |
| [ ] | `fire-crackle` | Fire crackling | warmth, fellowship | [`fire crackle`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=fire%20crackle) | AH | ElevenLabs ✓ |

## Church & devotional (Christian context)

| | Name | Sound | Use | Search (AudioHero) | Source | AI stand-in |
|---|---|---|---|---|---|---|
| [x] | ★ `church-bell` | Church bell, single toll, distant | calling, time | [`church bell single`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=church%20bell%20single) | AH | ElevenLabs ✓ |
| [x] | ★ `match-candle` | Match strike + candle | prayer, light | [`match strike`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=match%20strike) | AH | MMAudio ✓ |
| [x] | ★ `church-room` | Quiet church room tone | stillness | [`church interior ambience`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=church%20interior%20ambience) | AH | ElevenLabs (guess) |
| [ ] | `hand-bell` | Small hand bell | a gentle call | [`hand bell`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=hand%20bell) | AH | ElevenLabs (guess) |
| [ ] | `door-creak` | Wooden door creak (church) | entering | [`door creak wood`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=door%20creak%20wood) | AH | ElevenLabs (guess) |
| [ ] | `congregation` | Congregation rustle / pews | gathering | [`church congregation ambience`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=church%20congregation%20ambience) | AH | ElevenLabs (guess) |
| [ ] | `door-knock` | Knock on a wooden door | "I stand at the door and knock" | [`knock wooden door`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=knock%20wooden%20door) | AH | ElevenLabs ✓ |

## Cambodian daily life (local colour Khmer viewers recognise)

| | Name | Sound | Use | Search (AudioHero) | Source | AI stand-in |
|---|---|---|---|---|---|---|
| [x] | ★ `moto-traffic` | Motorbike traffic, city | Phnom Penh busyness | [`motorbike traffic asia`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=motorbike%20traffic%20asia) | AH | either ✓ (tie) |
| [x] | ★ `moto-horns` | Motorbike horns | frustration | [`scooter horn`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=scooter%20horn) | AH | ElevenLabs (guess) |
| [ ] | `tuk-tuk` | Tuk-tuk / small engine idle | the street | [`tuk tuk`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=tuk%20tuk) | AH | either (guess) |
| [ ] | `market` | Asian market ambience | crowds, daily life | [`market asia ambience`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=market%20asia%20ambience) | AH | ElevenLabs (guess) |
| [ ] | `wok-sizzle` | Wok sizzle | family, home | [`wok sizzle`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=wok%20sizzle) | AH | MMAudio ✓ |
| [ ] | `kids-distant` | Kids playing in the distance | a village, joy | [`children playing distant`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=children%20playing%20distant) | AH | ElevenLabs (guess) |
| [ ] | `dogs-distant` | Dogs barking in the distance | a village at night | [`dog bark distant`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=dog%20bark%20distant) | AH | ElevenLabs (guess) |
| [ ] | `school-bell` | School bell | children, learning | [`school bell`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=school%20bell) | AH | ElevenLabs (guess) |

## People & emotion (no words)

| | Name | Sound | Use | Search (AudioHero) | Source | AI stand-in |
|---|---|---|---|---|---|---|
| [x] | ★ `heartbeat-calm` | Heartbeat, calm | stillness | [`heartbeat slow`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=heartbeat%20slow) | AH | either ✓ (tie) |
| [x] | ★ `heartbeat-fast` | Heartbeat, fast | anxiety, anger | [`heartbeat fast`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=heartbeat%20fast) | AH | either (guess) |
| [x] | ★ `footsteps-path` | Footsteps on a path | "walk by the Spirit" | [`footsteps gravel path`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=footsteps%20gravel%20path) | AH | MMAudio ✓ |
| [x] | ★ `breath-out` | Deep breath in / out | relief, rest | [`breath exhale`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=breath%20exhale) | AH | ElevenLabs ✓ |
| [ ] | `sigh` | Sigh | weariness | [`sigh`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=sigh) | AH | ElevenLabs (guess) |
| [ ] | `footsteps-indoor` | Footsteps, indoor | coming home | [`footsteps wood floor`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=footsteps%20wood%20floor) | AH | ElevenLabs (guess) |
| [ ] | `running` | Running footsteps | urgency | [`running footsteps`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=running%20footsteps) | AH | MMAudio (guess) |
| [ ] | `gasp` | Gasp | a realisation | [`gasp`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=gasp) | AH | ElevenLabs (guess) |

## Musical accents & shimmer

| | Name | Sound | Use | Search (AudioHero) | Source | AI stand-in |
|---|---|---|---|---|---|---|
| [x] | ★ `wind-chimes` | Wind chimes | light, a gold moment | [`wind chimes`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=wind%20chimes) | AH | ElevenLabs (guess) |
| [x] | ★ `chime-shimmer` | Bright bell shimmer | a word lands softly | [`chime shimmer`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=chime%20shimmer) | Either | ElevenLabs (guess) |
| [x] | ★ `piano-note` | Single piano note / chord | a quiet ending | [`piano single note`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=piano%20single%20note) | AH | ElevenLabs (guess) |
| [ ] | `harp-gliss` | Harp glissando | grace, wonder | [`harp glissando`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=harp%20glissando) | AH | ElevenLabs (guess) |
| [ ] | `glockenspiel` | Glockenspiel ding | a small highlight | [`glockenspiel`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=glockenspiel) | AH | ElevenLabs (guess) |
| [ ] | `music-box` | Music box | childhood, memory | [`music box`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=music%20box) | AH | ElevenLabs (guess) |
| [ ] | `sparkle` | Sparkle / twinkle | stars, a reveal | [`sparkle twinkle`](https://download.audiohero.com/tracks?custom_6217%5B%5D=Sound%20Effect&s=sparkle%20twinkle) | Either | ElevenLabs (guess) |
