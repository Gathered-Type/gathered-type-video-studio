"""Google Lyria music for Gladframe videos.

Used from each video's music.py:

    import sys; sys.path.insert(0, '../../tools')
    from lyria import music, takes
    SECTIONS = [('0:00', '0:09', 'Same routine', 'the same two-note felt piano figure ...', 2), ...]
    takes(sys.argv[1:], lambda tag: music(f'audio/music_{tag}', seconds=34, bpm=80, key='D major',
                                          style=STYLE, sections=SECTIONS))

`python3 music.py a b c` then writes three takes in parallel. Each take is audio/music_<tag>.mp3 plus
audio/music_<tag>.lyria.json: the prompt, the model and whatever text the model returns. Always time the visuals from
tools/analyze_music.py, not from the plan.

Backend (override with model=... or $LYRIA_MODEL):
- lyria-3.5 on the Gemini API: $GEMINI_API_KEY or $GOOGLE_GEMINI_API_KEY (AI Studio, paid tier, $0.08 per song).
  MP3 192 kbps only in practice: the documented WAV option returns HTTP 400 / "not supported" (2026-09-28). Ignores
  the requested length (36 s asked, 36-118 s returned; some takes end by themselves), 17-37 s per take, and its
  content filter sometimes blocks a harmless prompt ("unspecified policy reason") - music() retries.
It returns 44.1 kHz stereo with a SynthID watermark. There is no negative prompt, seed or BPM field: tempo, key,
length, intensity and structure all go in the prompt text (Google's "detailed structure" format, below).
Write prompts in English and never name artists or songs (the safety filter rejects them).

Quiet intros: Lyria likes to open with seconds of near-silence or a slow swell, which kills a 30 s short's hook.
music() measures every take with presence() and re-rolls (up to twice, keeping the best) when the music needs more
than 1 s from its first sound to reach full level. Digital silence before the first sound is fine - the edit
trims it - and is saved as "lead" in the .lyria.json.
"""
import array
import base64
import json
import math
import mimetypes
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from costs import record
from keys import get

GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent'


def gemini_key(required=False):
    return get('GEMINI_API_KEY', required=False) or get('GOOGLE_GEMINI_API_KEY', required=required)


def default_model():
    return os.environ.get('LYRIA_MODEL') or 'lyria-3.5'


def build_prompt(seconds, bpm, key, style, sections):
    """Google's detailed-structure prompt: length, tempo and key (optional; a section may set its own) up front,
    then one line per timed section: (start 'm:ss', end 'm:ss', name, description, intensity 1-10)."""
    head = f'Create a {seconds}-second instrumental track at {bpm} BPM' + (f' in {key}' if key else '') + f'. {style.strip()}'
    body = [f'[{a} - {b}] {name}: {desc.strip()} Intensity: {level}/10.' for a, b, name, desc, level in sections]
    return '\n'.join([head, *body, 'Instrumental only, no vocals.'])


def _request(model, parts):
    if not model.startswith('lyria-3.5'):
        sys.exit(f'{model} is not supported: Gladframe uses Lyria 3.5 through the Gemini API')
    body = {'contents': [{'role': 'user', 'parts': parts}], 'generationConfig': {'responseModalities': ['AUDIO', 'TEXT']}}
    headers = {'Content-Type': 'application/json', 'User-Agent': 'curl/8.7.1'}
    headers['x-goog-api-key'] = gemini_key(required=True)  # no responseFormat: asking for WAV is rejected; MP3 it is
    url = GEMINI.format(model=model)
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers=headers)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=600) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            msg = e.read()[:600].decode(errors='replace')
            if e.code in (429, 500, 503) and attempt < 3:
                time.sleep(10 * (attempt + 1))
                continue
            sys.exit(f'{model} -> HTTP {e.code}: {msg}')


def presence(path):
    """(lead, ramp) in seconds: lead = near-silence (< -55 dBFS) before the first sound, which the edit trims;
    ramp = time from the first sound until the music, averaged over 0.5 s, is within 12 dB of its 0:12-0:24 level.
    Calibrated on the round-1 prompt test (2026-09-28): the intros that felt too quiet had ramps of 7-12 s, the
    good ones under 0.6 s."""
    sr, hop = 8000, 400                               # 50 ms windows
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-t', '26', '-i', path, '-ac', '1', '-ar', str(sr), '-f', 's16le', '-'],
                         capture_output=True, check=True).stdout
    a = array.array('h', raw)
    power = [sum(x * x for x in a[i:i + hop]) / hop / 32768 ** 2 for i in range(0, len(a) - hop, hop)]
    db = lambda p: 10 * math.log10(max(p, 1e-12))
    body = db(sum(power[240:480]) / max(1, len(power[240:480])))
    first = next((i for i, p in enumerate(power) if db(p) > -55), 0)
    full = next((i for i in range(first, len(power)) if db(sum(power[i:i + 10]) / 10) > body - 12), len(power))
    return round(first * hop / sr, 2), round(max(0, full - first) * hop / sr, 2)


def _plan(text):
    """The model's section plan, e.g. 'bpm: 80.0 ... [[A1]]\\n[12.0:] A warm, blossoming ...'."""
    bpm = re.search(r'^bpm:\s*([\d.]+)', text, re.M)
    starts = [float(s) for s in re.findall(r'^\[([\d.]+):\]', text, re.M)]
    return (float(bpm.group(1)) if bpm else None), starts


def music(out, prompt=None, *, seconds=None, bpm=None, key=None, style='', sections=(), images=(), model=None,
          max_ramp=1.0, rolls=3):
    """Generate one take. `out` has no extension: .mp3 is added (.flac if a model ever returns WAV).

    Pass either a ready prompt or seconds/bpm/key/style/sections for build_prompt(). `images` are optional
    mood references (up to 10 paths, e.g. the article's og.png) - Lyria reads their mood and colour.
    A take whose intro ramps for more than `max_ramp` s is re-rolled, up to `rolls` generations in all
    (max_ramp=None keeps the first take, e.g. for a deliberately quiet opening). Returns the audio path.
    """
    best = None
    for roll in range(rolls):
        path, info = _generate(out, prompt, seconds, bpm, key, style, sections, images, model)
        # Lyria is priced per song ($0.04 for the 30 s clip model); Gemini reports no cost, so this is the price list
        record('music', 'google', info['model'], 0.04 if 'clip' in info['model'] else 0.08, 'price list',
               take=os.path.basename(out).replace('music_', ''), roll=roll + 1, seconds=round(info['seconds'], 1))
        lead, ramp = presence(path)
        info.update(lead=lead, ramp=ramp, roll=roll + 1)
        if best is None or ramp < best[1]['ramp']:
            best = (_keep(path, out, roll), info)
        verdict = 'ok' if max_ramp is None or ramp <= max_ramp else f'QUIET INTRO (> {max_ramp:g} s)'
        print(f'  {os.path.basename(out)}: {lead:.2f}s silence, then {ramp:.1f}s to full level - {verdict}', flush=True)
        if max_ramp is None or ramp <= max_ramp:
            break
    path, info = best
    final = out + os.path.splitext(path)[1]
    if path != final:
        os.replace(path, final)
    for ext in ('.mp3', '.flac'):                     # drop the other rolls
        for f in (out + f'.roll{r}{ext}' for r in range(rolls)):
            if os.path.exists(f):
                os.remove(f)
    with open(out + '.lyria.json', 'w') as fh:
        json.dump(info, fh, indent=1, ensure_ascii=False)
    return final


def _keep(path, out, roll):
    """Park a roll under its own name so a later, worse roll cannot overwrite it."""
    kept = out + f'.roll{roll}' + os.path.splitext(path)[1]
    os.replace(path, kept)
    return kept


def _generate(out, prompt, seconds, bpm, key, style, sections, images, model):
    model = model or default_model()
    prompt = prompt or build_prompt(seconds, bpm, key, style, sections)
    parts = [{'text': prompt}]
    for path in images:
        with open(path, 'rb') as fh:
            parts.append({'inlineData': {'mimeType': mimetypes.guess_type(path)[0] or 'image/png',
                                         'data': base64.b64encode(fh.read()).decode()}})
    t0 = time.time()
    for attempt in range(3):                          # Lyria 3.5's filter sometimes blocks a prompt it accepted before
        data = _request(model, parts)
        texts, audio, mime = [], None, None
        for part in ((data.get('candidates') or [{}])[0].get('content') or {}).get('parts', []):   # order not guaranteed
            if 'inlineData' in part:
                audio, mime = base64.b64decode(part['inlineData']['data']), part['inlineData']['mimeType']
            elif part.get('text'):
                texts.append(part['text'])
        if audio is not None:
            break
        print(f'{model}: no audio (attempt {attempt + 1}): {json.dumps(data)[:300]}', flush=True)
    if audio is None:
        sys.exit(f'{model} returned no audio after 3 attempts')
    os.makedirs(os.path.dirname(out) or '.', exist_ok=True)
    if 'wav' in mime:
        path = out + '.flac'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', '-', '-c:a', 'flac', path], input=audio, check=True)
    else:
        path = out + '.mp3'
        with open(path, 'wb') as fh:
            fh.write(audio)
    length = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path],
                                  capture_output=True, text=True).stdout)
    plan_bpm, starts = _plan('\n'.join(texts))
    plan = f'model plan {plan_bpm} bpm, sections at {", ".join(f"{s:g}" for s in starts)}s' if starts else 'no plan returned'
    print(f'wrote {path}: {length:.2f}s from {model} in {time.time() - t0:.0f}s; {plan}', flush=True)
    return path, {'model': data.get('modelVersion', model), 'prompt': prompt, 'images': list(images), 'seconds': length,
                  'plan_bpm': plan_bpm, 'plan_section_starts': starts, 'text': texts}


def takes(tags, make):
    """Run make(tag) for several takes in parallel (default: one take, 'a')."""
    tags = list(tags) or ['a']
    with ThreadPoolExecutor(max_workers=min(4, len(tags))) as pool:
        return list(pool.map(make, tags))
