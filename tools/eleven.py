"""ElevenLabs helpers (fallback): music (composition plan) and sound effects.

The defaults are now Google Lyria for music (tools/lyria.py) and fal.ai for sound effects (tools/sfx.py,
which calls ElevenLabs Sound Effects v2 through fal). This direct API made library/sfx/ and is the music fallback. The key comes from $ELEVENLABS_API_KEY or .env (tools/keys.py).
Pay-as-you-go rates (2026-09): Music $0.15/min, Sound Effects $0.12/min.
The Music API needs a paid plan; Khmer text-to-speech is not supported (see README).
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

from costs import record
from keys import get


def api_key():
    return get('ELEVENLABS_API_KEY')


def _post(path, body, out):
    # A curl-like User-Agent avoids Cloudflare 403s that the default urllib agent can trigger.
    headers = {'xi-api-key': api_key(), 'Content-Type': 'application/json', 'User-Agent': 'curl/8.7.1'}
    req = urllib.request.Request('https://api.elevenlabs.io' + path, data=json.dumps(body).encode(), headers=headers)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                data = r.read()
            os.makedirs(os.path.dirname(out) or '.', exist_ok=True)
            with open(out, 'wb') as fh:
                fh.write(data)
            print('wrote', out, flush=True)
            return out
        except urllib.error.HTTPError as e:
            msg = e.read()[:400].decode(errors='replace')
            if e.code == 429 and attempt < 3:  # the key allows only a few concurrent requests
                time.sleep(5 * (attempt + 1))
                continue
            raise RuntimeError(f'{path} -> HTTP {e.code}: {msg}')


def music(sections, out, positive=(), negative=()):
    """Generate an instrumental track from a composition plan.

    sections: list of (name, positive_styles, negative_styles, duration_ms). Section timings are only
    approximate - always run tools/analyze_music.py on the result and time the visuals to what came back.
    Add a 4s "final chord" section at the end: the model tends to fade out during its last section.
    """
    plan = {
        'positive_global_styles': list(positive),
        'negative_global_styles': list(negative),
        'sections': [{'section_name': n, 'positive_local_styles': p, 'negative_local_styles': ng, 'duration_ms': d, 'lines': []}
                     for n, p, ng, d in sections],
    }
    with open(out.rsplit('.', 1)[0] + '.plan.json', 'w') as fh:
        json.dump(plan, fh, indent=1)
    path = _post('/v1/music?output_format=mp3_44100_128', {'composition_plan': plan, 'model_id': 'music_v1'}, out)
    minutes = sum(d for *_, d in sections) / 60000
    record('music', 'elevenlabs', 'music_v1', 0.15 * minutes, 'price list', file=os.path.basename(out), minutes=round(minutes, 2))
    return path


def sound(prompt, seconds, out, influence=0.5):
    """Generate one sound effect (0.5-30s). Results peak near 0 dBFS - mix them with gains below 1."""
    body = {'text': prompt, 'duration_seconds': seconds, 'prompt_influence': influence}
    path = _post('/v1/sound-generation?output_format=mp3_44100_128', body, out)
    record('effect', 'elevenlabs', 'sound-generation-v2', 0.12 * seconds / 60, 'price list',
           file=os.path.basename(out), seconds=seconds)
    return path
