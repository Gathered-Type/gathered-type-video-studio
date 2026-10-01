"""A video's audio pipeline, driven by videos/<slug>/project.json - what the editor runs, and what you can run.

    python3 tools/project.py music  videos/<slug> [tag ...] [--n 1]   Lyria takes -> audio/music_<tag>.mp3 (+ .lyria.json)
    python3 tools/project.py takes  videos/<slug>                     JSON list of the music takes on disk
    python3 tools/project.py edit   videos/<slug>                     the chosen take, trimmed/spliced -> audio/music_edit.wav
    python3 tools/project.py sfx    videos/<slug> [name ...]          effects (tools/sfx.py; unchanged takes are cached)
    python3 tools/project.py choose videos/<slug> <name> <take>       use another take of an effect
    python3 tools/project.py mix    videos/<slug>                     music edit + the page's cue() calls -> audio/mix.wav

project.json (the page's own JSON block holds text and timing; this file holds the audio and the article):
{
  "article": {"url": "https://example.org/article/", "title": "..."},
  "music": {
    "model": null,                  null = tools/lyria.py default (Lyria 3.5 with a Gemini key)
    "seconds": 36, "bpm": 80, "key": null,
    "style": "one paragraph: instruments, mood, recording (README step 4)",
    "sections": [["0:00", "0:12", "Opening", "what happens, how loud", 4], ...],
    "reference_image": false,       true also sends og.png as a mood reference
    "take": "h",                    the take in use: audio/music_<take>.mp3
    "offset": 0.0,                  start the take here (s), or
    "segments": [[0, 3.04], [6.04, 40]],   splice these source ranges (cut ~20 ms before beat onsets)
    "gain": 0.9,
    "notes": "what the take does where - for the next person"
  },
  "sfx": {"whoosh": {"prompt": "...", "seconds": 1.5, "model": "elevenlabs", "influence": 0.7, "variants": 4}, ...},
  "sfx_variants": 3,
  "mix": {"fade_out": 1.0}
}
Every sfx entry is tools/sfx.py's (prompt, seconds, options) with the options inline, plus "take": k when a take
was picked by ear (choose) - regenerating keeps that pick instead of the automatic one.
"""
import glob
import json
import os
import string
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)


def load(vdir):
    with open(os.path.join(vdir, 'project.json')) as fh:
        return json.load(fh)


def save(vdir, proj):
    with open(os.path.join(vdir, 'project.json'), 'w') as fh:
        json.dump(proj, fh, indent=2, ensure_ascii=False)
        fh.write('\n')


def page_data(vdir):
    """The page's JSON block (lib/video.js), or {} for a page that isn't data-driven."""
    html = open(os.path.join(vdir, 'index.html')).read()
    tag = '<script type="application/json" id="video">'
    if tag not in html:
        return {}
    return json.loads(html.split(tag, 1)[1].split('</script>', 1)[0])


def take_file(tag):
    files = [f for f in glob.glob(f'audio/music_{tag}.*') if os.path.splitext(f)[1] in ('.mp3', '.flac', '.wav')]
    if not files:
        sys.exit(f'no audio for music take "{tag}" (audio/music_{tag}.mp3)')
    return files[0]


def takes():
    out = []
    for f in sorted(glob.glob('audio/music_*.*')):
        tag, ext = os.path.splitext(os.path.basename(f))
        tag = tag[len('music_'):]
        if ext not in ('.mp3', '.flac') or tag == 'edit' or '.' in tag:
            continue
        info = {}
        if os.path.exists(f'audio/music_{tag}.lyria.json'):
            with open(f'audio/music_{tag}.lyria.json') as fh:
                meta = json.load(fh)
            info = {k: meta.get(k) for k in ('model', 'seconds', 'lead', 'ramp', 'prompt')}
        out.append({'tag': tag, 'file': f, 'mtime': os.path.getmtime(f), **info})
    return out


def free_tags(n):
    used = {t['tag'] for t in takes()}
    letters = [c for c in string.ascii_lowercase if c not in used]
    letters += [a + b for a in string.ascii_lowercase for b in string.ascii_lowercase if a + b not in used]
    return letters[:n]


def cmd_music(vdir, args):
    from lyria import music as lyria_music, takes as parallel
    m = load(vdir)['music']
    n = 1                              # one is usually enough: quiet intros are re-rolled (lyria.py)
    if '--n' in args:
        i = args.index('--n')
        n = int(args[i + 1])
        del args[i:i + 2]
    tags = args or free_tags(n)
    images = ['og.png'] if m.get('reference_image') else ()
    parallel(tags, lambda tag: lyria_music(f'audio/music_{tag}', seconds=m.get('seconds', 36), bpm=m.get('bpm', 80),
                                           key=m.get('key'), style=m['style'], sections=[tuple(s) for s in m['sections']],
                                           images=images, model=m.get('model')))


def music_edit(proj):
    from mixlib import Music
    m = proj['music']
    return Music(take_file(m['take']), offset=m.get('offset', 0.0), segments=m.get('segments'), gain=m.get('gain', 0.9))


def cmd_edit(vdir, args):
    out = music_edit(load(vdir)).render()
    print(f'wrote {out}')


def sfx_specs(proj):
    return {name: (s['prompt'], s['seconds'], {k: v for k, v in s.items() if k not in ('prompt', 'seconds', 'take')})
            for name, s in proj.get('sfx', {}).items()}


def cmd_sfx(vdir, args):
    from sfx import generate
    proj = load(vdir)
    specs = sfx_specs(proj)
    unknown = [a for a in args if a not in specs]
    if unknown:
        sys.exit(f'not in project.json "sfx": {", ".join(unknown)}')
    names = [k for k in specs if not args or k in args]
    # only=names: generate() otherwise filters by sys.argv, which here is ['sfx', <dir>] and matches nothing
    generate({k: specs[k] for k in names}, variants=proj.get('sfx_variants', 3), only=names)
    for name in names:                 # keep takes picked by ear
        take = proj['sfx'][name].get('take')
        if take is not None and os.path.exists(f'audio/raw/{name}_{take}.flac'):
            from sfx import choose
            choose(name, int(take))


def cmd_choose(vdir, args):
    from sfx import choose
    name, take = args[0], int(args[1])
    choose(name, take)
    proj = load(vdir)
    if name in proj.get('sfx', {}):
        proj['sfx'][name]['take'] = take
        save(vdir, proj)


def cmd_mix(vdir, args):
    from mixlib import mix, page_cues
    proj = load(vdir)
    duration = page_data('.').get('duration')
    if duration is None:
        subprocess.run(['node', os.path.join(HERE, 'timeline.mjs'), '.', '--json'], check=True)
        duration = json.load(open('audio/cues.json'))['duration']
    mix(music_edit(proj), page_cues(skip_missing=True), duration=duration, fade_out=proj.get('mix', {}).get('fade_out', 0.5))


COMMANDS = {'music': cmd_music, 'takes': None, 'edit': cmd_edit, 'sfx': cmd_sfx, 'choose': cmd_choose, 'mix': cmd_mix}

if __name__ == '__main__':
    if len(sys.argv) < 3 or sys.argv[1] not in COMMANDS:
        sys.exit(__doc__)
    cmd, vdir, rest = sys.argv[1], os.path.abspath(sys.argv[2]), sys.argv[3:]
    os.chdir(vdir)                     # the tools write audio/... relative to the video folder
    if cmd == 'takes':
        print(json.dumps(takes()))
    else:
        COMMANDS[cmd](vdir, rest)
