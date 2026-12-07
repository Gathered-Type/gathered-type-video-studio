"""Sound effects from fal.ai or the direct ElevenLabs API. Models (per sound: {'model': ...}):

  elevenlabs  fal-ai/elevenlabs/sound-effects/v2 (default) - 48 kHz stereo WAV, $0.002/s, ~3 s warm, no seed.
              The only fal model (tested 2026-09-28 against Sonilo, Stable Audio 2.5/3, Mirelo, Cassette and
              MMAudio) that makes real designed sounds: whooshes that rise and fall, risers, swells that bloom
              and decay, clean deep impacts, taps and page flips.
  sonilo      sonilo/v1.1/text-to-sound-effects - 44.1 kHz WAV, $0.0018/s, fills the exact duration: the most
              even rise-and-fall whoosh centred in its length; soft UI taps. Darker; impacts start with a click.
  mmaudio     fal-ai/mmaudio-v2/text-to-audio - 64 kbps mono MP3, $0.001/s, seeded. Crisp, small, high-frequency
              detail (page flip, clock tick, match strike, gravel footsteps) and hissy natural beds (birds, crickets,
              wind, wok sizzle): it won those by ear (experiments/sfx-compare rounds 1-4, README "Which model for which
              sound"). ElevenLabs wins sounds with body, resonance or pitch (knocks, thuds, bells, animals, breath,
              water, rain, fire), designed and UI sounds. Trained on VGGSound/AudioSet captions, so prompt like a
              caption ("clock tick", "footsteps on gravel"). Pads its clips with extra events and often ends on a
              cut-off burst (the trim handles it; use 4-6 takes).

Used from each video's sfx.py (run it from the video folder):

    import sys; sys.path.insert(0, '../../tools')
    from sfx import generate
    generate({
        'whoosh': ('Airy whoosh transition: starts quietly, swells quickly as it sweeps past, then fades away. '
                   'Bright, light, high-frequency air.', 1.5, {'influence': 0.7}),
        'impact': ('Deep soft cinematic impact, a low sub-bass boom with a smooth reverb tail', 3, {'tail_db': 60}),
        'birds':  ('birds chirping at sunrise, quiet morning', 10, {'model': 'mmaudio', 'trim': 'none'}),
    }, variants=3)

ElevenLabs prompting (from its docs and our tests, README step 7): describe the envelope ("starts quietly...
swells... fades away") and use its terms (whoosh, riser, impact, braam, one-shot, foley); never negate ("no
rumble" produced heavy sub-bass - say "bright, airy" instead); always give a duration (auto once picked 8 s).
- ElevenLabs renders loud and tonal sounds too hot and hard-clips them at full scale (3 of 8 comparison clips,
  pray-daily v7's whoosh): no output format avoids it, soft wording ("gentle, quiet, soft", never "huge, loud,
  epic") and influence 0.3-0.4 for swells, risers and chimes make it rarer. clean() detects clipped takes and the
  picker all but refuses them - generate 4 takes.
- Short foley one-shots: 1.0 s, influence 0.6-0.8, one physical action: "A single crisp page flip: one sheet of
  paper flicked over, a short papery swish and flap, close and dry, one-shot." ("tearing" gave 0.6 s of ripping.)
- Ambience: ElevenLabs birds are one or two close chirping birds over silence that often stop early - use
  MMAudio for birds; for other beds ask for 1.5-2x the length you need (it goes quiet early) and don't rely on loop.

For every name, `variants` takes run in parallel on fal's queue; takes whose request hasn't changed are
reused from audio/raw/. Each take is decoded, trimmed to its main (loudest) event, given a 4 ms fade-in and a
fade-out, peak-normalised to -1 dBFS and, if its stereo is so wide that a phone speaker (mono) would lose it
(left/right correlation < 0.3), narrowed. The best take - the most energy inside the kept event, the lowest
noise floor - becomes audio/sfx_<name>.flac (stereo 48 kHz, which mixlib finds by name); audio/sfx_<name>.json
records the model, prompt, loudest-at offset and every take's score. Raw downloads and a strip of all cleaned
takes (audio/raw/<name>.png, top = take 0: waveform on a square-root scale over a log spectrogram) stay in
audio/raw/ (git-ignored): look at it, and re-pick with `python3 ../../tools/sfx.py choose <name> <take>`.

Per-sound options: model, influence (elevenlabs, 0.6), negative / cfg / steps (mmaudio), variants and seed
(override the call's), trim ('event' | 'none'), head_db (how far below the peak the attack may start, 30 -
use 60 for risers and swells), tail_db (where the tail is cut, 30 - 45-60 for booms and blooms), fade
(fade-out length, 0.12 s). The trim also stops where a second event starts. The kept take is peak-normalised to
-1 dBTP (true peak).
"""
import array
import json
import math
import os
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from costs import record
from keys import get

NEGATIVE = 'music, speech, voice, talking'     # mmaudio's default negative prompt


def _payload(model, prompt, seconds, opts, seed):
    if model == 'elevenlabs':
        return {'text': prompt, 'duration_seconds': seconds, 'prompt_influence': opts.get('influence', 0.6),
                'output_format': 'pcm_48000'}
    if model == 'sonilo':
        return {'prompt': prompt, 'duration': seconds, 'audio_format': 'wav'}
    if model == 'mmaudio':
        return {'prompt': prompt, 'negative_prompt': opts.get('negative', NEGATIVE), 'duration': seconds,
                'num_steps': opts.get('steps', 25), 'cfg_strength': opts.get('cfg', 4.5), 'seed': seed}
    raise ValueError(f'unknown sfx model {model!r}')


# endpoint, raw file extension, seconds at the end of a take where the main event may not be (edge bursts)
MODELS = {'elevenlabs': ('fal-ai/elevenlabs/sound-effects/v2', 'wav', 0.0),
          'sonilo': ('sonilo/v1.1/text-to-sound-effects', 'wav', 0.0),
          'mmaudio': ('fal-ai/mmaudio-v2/text-to-audio', 'mp3', 0.25)}
DEFAULT_MODEL = 'elevenlabs'
SR = 48000
WIN = 480  # 10 ms


def _key():
    return get('FAL_KEY', required=False) or get('FAL_AI_API_KEY', required=False)


def _call(method, url, body=None, with_headers=False):
    token = _key()
    if not token:
        raise RuntimeError('fal.ai key not found (set FAL_AI_API_KEY or FAL_KEY)')
    headers = {'Authorization': 'Key ' + token}
    data = None
    if body is not None:
        headers['Content-Type'] = 'application/json'
        data = json.dumps(body).encode()
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=data, method=method, headers=headers), timeout=120) as r:
                out = json.loads(r.read())
                return (out, r.headers) if with_headers else out
        except urllib.error.HTTPError as e:
            msg = e.read()[:400].decode(errors='replace')
            if e.code in (429, 500, 502, 503) and attempt < 3:
                time.sleep(5 * (attempt + 1))
                continue
            raise RuntimeError(f'{url.split("?")[0]} -> HTTP {e.code}: {msg}')


def _file_url(obj):
    if isinstance(obj, dict):
        if isinstance(obj.get('url'), str):
            return obj['url']
        obj = list(obj.values())
    if isinstance(obj, list):
        for v in obj:
            u = _file_url(v)
            if u:
                return u
    return None


def fal_audio(endpoint, payload, out, timeout=900):
    """Submit one request to fal's queue, wait, download the audio file to `out`."""
    job = _call('POST', 'https://queue.fal.run/' + endpoint, payload)
    t0 = time.time()
    while True:     # use the returned URLs: they can drop the endpoint's subpath
        status = _call('GET', job['status_url'])
        if status['status'] == 'COMPLETED':
            break
        if time.time() - t0 > timeout:
            _call('PUT', job['cancel_url'])
            raise RuntimeError(f'fal timed out after {timeout}s')
        time.sleep(1)
    if status.get('error'):
        raise RuntimeError(f'fal error: {status["error"]}')
    result, headers = _call('GET', job['response_url'], with_headers=True)
    urllib.request.urlretrieve(_file_url(result), out)   # public URL that expires - download now
    # what it cost: fal reports the billable units of the request; its pricing API the price per unit
    units = float(headers.get('x-fal-billable-units') or 0)
    price = unit_price(endpoint)
    record('effect', 'fal', endpoint, units * price, 'billed' if headers.get('x-fal-billable-units') else 'price list',
           sound=os.path.basename(out).rsplit('.', 1)[0], units=units, unit_price=price)
    return out


_prices = {}
FALLBACK_PRICES = {'fal-ai/elevenlabs/sound-effects/v2': 0.002, 'fal-ai/mmaudio-v2/text-to-audio': 0.001, 'sonilo/v1.1/text-to-sound-effects': 0.0018}


def unit_price(endpoint):
    """fal's price per billable unit (per second for the audio models), from its pricing API, cached per run."""
    if endpoint not in _prices:
        try:
            data = _call('GET', 'https://api.fal.ai/v1/models/pricing?endpoint_id=' + endpoint)
            _prices[endpoint] = float(data['prices'][0]['unit_price'])
        except Exception:
            _prices[endpoint] = FALLBACK_PRICES.get(endpoint, 0.0)
    return _prices[endpoint]


def _load(path):
    """Decode to 48 kHz; returns (mono mix, left, right) - the mono mix is what a phone speaker plays."""
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    st = array.array('f')
    st.frombytes(raw)
    left, right = st[0::2], st[1::2]
    return array.array('f', ((a + b) / 2 for a, b in zip(left, right))), left, right


def _db(v):
    return 20 * math.log10(v) if v > 1e-10 else -200.0


def clean(src, dst, trim='event', head_db=30, tail_db=30, fade=0.12, edge=0.0):
    """Trim a take to its loudest event, fade, normalise the peak to -1 dBFS, narrow over-wide stereo, write
    stereo 48 kHz FLAC. Returns measurements: length, loudest_at (offset of the loudest 10 ms from the new
    start), snr, clean (share of the take's energy inside the kept event), corr (left/right correlation)."""
    x, left, right = _load(src)
    n = len(x) // WIN
    env = [_db(math.sqrt(sum(v * v for v in x[i * WIN:(i + 1) * WIN]) / WIN)) for i in range(n)]
    # MMAudio often ends a clip on a loud event cut off by the window edge: only look for the main event
    # where it has room to decay (not in the last `edge` seconds), and penalise a tail that runs into the edge.
    search = range(0, max(1, n - int(edge * 100))) if trim == 'event' else range(n)
    p = max(search, key=lambda i: env[i])
    floor = sorted(env)[n // 10]                      # 10th percentile of 10 ms windows
    cut_off = False
    if trim == 'event':
        # walk out from the peak until the level falls head_db / tail_db below it, or another event starts
        # (the level climbs 10 dB above the quietest point passed so far)
        # on a 50 ms power average: 10 ms windows swing +-10 dB on a sub-bass boom and look like new attacks
        pw = [10 ** (e / 10) for e in env]
        sm = [_db(math.sqrt(sum(pw[max(0, i - 2):i + 3]) / len(pw[max(0, i - 2):i + 3]))) for i in range(n)]
        top = sm[p]
        a, low = p, top
        while a > 0 and sm[a - 1] > top - head_db and sm[a - 1] < low + 10:
            a -= 1
            low = min(low, sm[a])
        a = max(0, a - 1)                             # 10 ms of pre-roll before the attack
        b, low = p, top
        while b < n - 1 and sm[b + 1] > top - tail_db and sm[b + 1] < low + 10:
            b += 1
            low = min(low, sm[b])
        cut_off = b >= n - 2
        start, end = a * WIN, min(len(x), (b + 1) * WIN + int(fade * SR))
    else:
        start, end = 0, len(x)
    total = sum(v * v for v in x[:max(end, search[-1] * WIN + WIN)]) or 1e-12   # an edge burst is dropped anyway
    kept = sum(v * v for v in x[start:end]) * (0.3 if cut_off else 1)
    L, R = left[start:end], right[start:end]
    lr = sum(a * b for a, b in zip(L, R))
    corr = lr / (math.sqrt(sum(a * a for a in L) * sum(b * b for b in R)) or 1e-12)
    clipped = _clipped(L, R)
    # a very wide take loses up to 4 dB (and its body) on a phone speaker: pull the channels together
    narrow = 'pan=stereo|c0=0.65*c0+0.35*c1|c1=0.35*c0+0.65*c1,' if corr < 0.3 else ''
    if narrow:
        L, R = [0.65 * a + 0.35 * b for a, b in zip(L, R)], [0.35 * a + 0.65 * b for a, b in zip(L, R)]
    peak = max(max(abs(v) for v in L), max(abs(v) for v in R)) or 1e-9   # measured after narrowing
    gain = 10 ** (-1 / 20) / peak
    length = (end - start) / SR
    fades = f'afade=t=in:d=0.004,afade=t=out:st={max(0, length - fade):.3f}:d={fade:.3f}'
    if trim != 'event':
        fades = f'afade=t=in:d=0.3,afade=t=out:st={max(0, length - 0.8):.3f}:d=0.8'
    for attempt in range(2):                          # second pass only if inter-sample peaks overshoot -1 dBTP
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-af',
                        f'aresample={SR},aformat=channel_layouts=stereo,atrim=start_sample={start}:end_sample={end},asetpts=PTS-STARTPTS,'
                        f'{narrow}volume={gain:.4f},{fades},asetnsamples=n=4096:p=0',   # FLAC rejects a tiny first frame
                        '-c:a', 'flac', dst], check=True)
        r = subprocess.run(['ffmpeg', '-hide_banner', '-i', dst, '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'],
                           capture_output=True, text=True).stderr
        tp = float(r[r.rindex('Peak:'):].split()[1]) if 'Peak:' in r else -99
        if tp <= -0.95:
            break
        gain *= 10 ** ((-1 - tp) / 20)
    return {'length': round(length, 3), 'loudest_at': round((p * WIN - start) / SR + 0.005, 3),
            'snr': round(env[p] - floor, 1), 'clean': round(kept / total, 3), 'corr': round(corr, 2), 'clipped': clipped}


def _clipped(left, right):
    """Hard-clipped at the source (ElevenLabs renders loud and tonal sounds too hot): the peak is near full
    scale and the waveform sits on it again and again (flat tops), where a natural sound touches its peak once or
    a few times. Checked on the kept part of the take, both channels."""
    peak = max(max((abs(v) for v in left), default=0), max((abs(v) for v in right), default=0))
    if peak < 10 ** (-1 / 20):
        return False
    near = peak * 10 ** (-0.1 / 20)
    full = hits = 0                                   # counted over both channels together
    for ch in (left, right):
        full += sum(1 for v in ch if abs(v) >= 0.99997)
        inside = False
        for v in ch:
            if abs(v) >= near:
                if not inside:
                    hits += 1
                inside = True
            else:
                inside = False
    return (full >= 5 and hits >= 5) or hits >= 8


def _score(m):
    # clean single event, low noise floor, stereo that survives a phone speaker (mono), not clipped at the source
    return (m['clean'] * min(1.0, m['snr'] / 50) * (0.7 if m.get('corr', 1) < 0.3 else 1)
            * (0.2 if m.get('clipped') else 1))


def _strip(takes, out, px_per_s=400):
    """One row per take: waveform (sqrt scale, so quiet junk shows) over a log-frequency spectrogram,
    400 px per second on a shared time axis. Top row = take 0."""
    pics = []
    for path in takes:
        w = max(40, int(px_per_s * float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration',
                                                        '-of', 'csv=p=0', path], capture_output=True, text=True).stdout)))
        pic = f'{path}.png'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', path, '-filter_complex',
                        f'[0:a]aformat=channel_layouts=mono,asplit[a][b];'
                        f'[a]showwavespic=s={w}x90:scale=sqrt:colors=white[w];'
                        f'[b]showspectrumpic=s={w}x110:legend=0:fscale=log:color=intensity[s];'
                        f'[w][s]vstack', pic], check=True)
        pics.append(pic)
    width = max(int(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=width', '-of', 'csv=p=0', p],
                                   capture_output=True, text=True).stdout) for p in pics)
    ins = [a for p in pics for a in ('-i', p)]
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex',
                    ''.join(f'[{i}:v]pad={width}:ih+8:0:0:0x404040[p{i}];' for i in range(len(pics)))
                    + ''.join(f'[p{i}]' for i in range(len(pics))) + (f'vstack=inputs={len(pics)}' if len(pics) > 1 else 'null'),
                    out], check=True)


def _one(name, spec, variants, base_seed):
    prompt, seconds, *rest = spec
    opts = rest[0] if rest else {}
    model = opts.get('model', DEFAULT_MODEL)
    endpoint, ext, edge = MODELS[model]
    fal = _key()
    direct_eleven = model == 'elevenlabs' and not fal and get('ELEVENLABS_API_KEY', required=False)
    if not fal and not direct_eleven:
        if model != 'elevenlabs' and get('ELEVENLABS_API_KEY', required=False):
            raise RuntimeError(f'{model} needs fal.ai; choose ElevenLabs or add FAL_AI_API_KEY')
        raise RuntimeError('no sound-effect provider: add FAL_AI_API_KEY or ELEVENLABS_API_KEY')
    if direct_eleven:
        ext, edge = 'mp3', 0.0
    trim_opts = {k: opts[k] for k in ('trim', 'head_db', 'tail_db', 'fade') if k in opts}
    variants, base_seed = opts.get('variants', variants), opts.get('seed', base_seed)
    os.makedirs('audio/raw', exist_ok=True)
    seeds = [base_seed + 101 * k for k in range(variants)]

    def take(k):
        provider = 'elevenlabs-direct' if direct_eleven else 'fal'
        request = {'provider': provider, 'model': model, 'take': k, 'payload': _payload(model, prompt, seconds, opts, seeds[k])}
        raw, sidecar = f'audio/raw/{name}_{k}.{ext}', f'audio/raw/{name}_{k}.json'
        cached = os.path.exists(raw) and os.path.exists(sidecar) and json.load(open(sidecar)) == request
        if not cached:                                # re-running only re-cleans takes whose request is unchanged
            if direct_eleven:
                from eleven import sound
                sound(prompt, seconds, raw, opts.get('influence', 0.6))
            else:
                fal_audio(endpoint, request['payload'], raw)
            with open(sidecar, 'w') as fh:
                json.dump(request, fh)
        m = clean(raw, f'audio/raw/{name}_{k}.flac', edge=edge, **trim_opts)
        return dict(take=k, seed=seeds[k] if model == 'mmaudio' else None, **m)

    with ThreadPoolExecutor(max_workers=variants) as pool:
        results = list(pool.map(take, range(variants)))
    best = max(results, key=_score)
    _strip([f'audio/raw/{name}_{r["take"]}.flac' for r in results], f'audio/raw/{name}.png')
    shutil.copy(f'audio/raw/{name}_{best["take"]}.flac', f'audio/sfx_{name}.flac')
    info = {'provider': 'elevenlabs' if direct_eleven else 'fal', 'model': model, 'prompt': prompt, 'seconds': seconds,
            'options': opts, 'chosen': best['take'], **best, 'takes': results}
    with open(f'audio/sfx_{name}.json', 'w') as fh:
        json.dump(info, fh, indent=1)
    rows = '  '.join(f'{r["take"]}:{_score(r):.2f}' for r in results)
    clipped = sum(1 for r in results if r.get('clipped'))
    print(f'sfx_{name}.flac <- {model} take {best["take"]}: {best["length"]}s, loudest at {best["loudest_at"]}s, '
          f'snr {best["snr"]} dB, clean {best["clean"]}, stereo corr {best["corr"]} | scores {rows}'
          + (f' | {clipped} of {len(results)} takes clipped at the source' if clipped else '')
          + ('  WARNING: the chosen take is clipped - soften the prompt / lower influence and regenerate' if best.get('clipped') else ''),
          flush=True)
    return info


def generate(sounds, variants=4, seed=1000, only=None):
    """sounds: {name: (prompt, seconds[, options])}. `only` (or command-line names) limits the run."""
    only = only or sys.argv[1:]
    names = [n for n in sounds if not only or n in only]
    def run(name):
        try:
            return _one(name, sounds[name], variants, seed)
        except Exception as e:                        # one failed effect shouldn't lose the others
            print(f'sfx_{name}: FAILED - {e}', flush=True)

    with ThreadPoolExecutor(max_workers=max(1, len(names))) as pool:
        results = list(pool.map(run, names))
    failed = [name for name, result in zip(names, results) if result is None]
    if failed:
        raise RuntimeError('sound-effect generation failed: ' + ', '.join(failed))
    return results


def choose(name, take):
    """Swap in another take of an effect generated earlier (after looking at audio/raw/<name>.png)."""
    with open(f'audio/sfx_{name}.json') as fh:
        info = json.load(fh)
    r = next(r for r in info['takes'] if r['take'] == take)
    shutil.copy(f'audio/raw/{name}_{take}.flac', f'audio/sfx_{name}.flac')
    info.update(chosen=take, **r)
    with open(f'audio/sfx_{name}.json', 'w') as fh:
        json.dump(info, fh, indent=1)
    print(f'sfx_{name}.flac <- take {take}: loudest at {r["loudest_at"]}s')


if __name__ == '__main__':
    if len(sys.argv) == 4 and sys.argv[1] == 'choose':
        choose(sys.argv[2], int(sys.argv[3]))
    else:
        sys.exit(__doc__)
