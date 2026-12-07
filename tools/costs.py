"""What each video costs: every paid API call appends a line to videos/<slug>/costs.jsonl (the editor shows them).

    from costs import record
    record('music', 'google', 'lyria-3.5', 0.08, 'price list', tag='a', roll=1)

Fields: at (UTC ISO time), what (music | effect | assistant), provider, model, usd, basis, detail.
basis says how sure the number is:
  billed      the provider reported it: fal's x-fal-billable-units x its unit price (pricing API), OpenRouter's usage.cost
  price list  a flat price from the provider's price list (Lyria: $0.08 a song, $0.04 a 30 s clip - Gemini reports none)
  subscription  covered by a subscription (Claude Code signed in with a Claude plan); usd is 0, detail.api_usd what the
              same usage would cost at API prices
The line goes to the video folder the tool runs in (a folder with project.json, index.html or article.json); runs
elsewhere (experiments/) are not recorded. Set GLADFRAME_COSTS_DIR to record somewhere else.
"""
import datetime
import json
import os


def ledger_dir():
    d = os.environ.get('GLADFRAME_COSTS_DIR') or os.getcwd()
    return d if any(os.path.exists(os.path.join(d, f)) for f in ('project.json', 'index.html', 'article.json')) else None


def record(what, provider, model, usd, basis, **detail):
    d = ledger_dir()
    if d is None:
        return
    line = {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'), 'what': what, 'provider': provider,
            'model': model, 'usd': round(float(usd), 6), 'basis': basis, 'detail': detail}
    with open(os.path.join(d, 'costs.jsonl'), 'a') as fh:
        fh.write(json.dumps(line, ensure_ascii=False) + '\n')


def backfill(vdir):
    """For takes made before costs were recorded: estimate them from the files on disk (basis 'estimate', dated by the
    file). Deleted or regenerated takes aren't on disk any more, so this is a lower bound. With a ledger already there,
    only files older than its first line are counted, and it runs once (marked by a 'backfill' line)."""
    import glob
    path = os.path.join(vdir, 'costs.jsonl')
    since, known = None, set()
    if os.path.exists(path):
        old = [json.loads(l) for l in open(path) if l.strip()]
        if any(e.get('detail', {}).get('backfilled') for e in old):
            raise SystemExit(f'{path} already has backfilled estimates')
        since = min((datetime.datetime.fromisoformat(e['at']) for e in old), default=None)
        known = {e['detail'].get('take') or e['detail'].get('sound') for e in old}      # recorded for real already
    lines = []
    stamp = lambda f: datetime.datetime.fromtimestamp(os.path.getmtime(f), datetime.timezone.utc)
    for f in sorted(glob.glob(os.path.join(vdir, 'audio', 'music_*.lyria.json'))):
        meta = json.load(open(f))
        model = meta.get('model') or 'lyria'
        lines.append(('music', 'google', model, (0.04 if 'clip' in model else 0.08) * max(1, meta.get('roll') or 1),
                      {'take': os.path.basename(f).split('.')[0].replace('music_', ''), 'rolls': meta.get('roll') or 1}, stamp(f)))
    for f in sorted(glob.glob(os.path.join(vdir, 'audio', 'music_*.plan.json'))):
        plan = json.load(open(f))
        minutes = sum(s.get('duration_ms', 0) for s in plan.get('sections', [])) / 60000
        lines.append(('music', 'elevenlabs', 'music_v1', 0.15 * minutes, {'file': os.path.basename(f), 'minutes': round(minutes, 2)}, stamp(f)))
    prices = {'elevenlabs': ('fal-ai/elevenlabs/sound-effects/v2', 0.002), 'mmaudio': ('fal-ai/mmaudio-v2/text-to-audio', 0.001),
              'sonilo': ('sonilo/v1.1/text-to-sound-effects', 0.0018)}
    for f in sorted(glob.glob(os.path.join(vdir, 'audio', 'raw', '*_[0-9]*.json'))):
        try:
            req = json.load(open(f))
        except Exception:
            continue
        if not isinstance(req, dict) or 'payload' not in req:
            continue
        endpoint, price = prices.get(req.get('model'), (req.get('model'), 0.002))
        p = req['payload']
        seconds = p.get('duration_seconds') or p.get('duration') or p.get('seconds_total') or 0
        lines.append(('effect', 'fal', endpoint, float(seconds) * price, {'sound': os.path.basename(f)[:-5], 'units': seconds}, stamp(f)))
    if since:
        lines = [l for l in lines if l[5] < since and (l[4].get('take') or l[4].get('sound')) not in known]
    with open(path, 'a') as fh:           # appended (a running tool may be appending too); the editor sorts by time
        for what, provider, model, usd, detail, at in lines:
            fh.write(json.dumps({'at': at.isoformat(timespec='seconds'), 'what': what, 'provider': provider, 'model': model, 'usd': round(usd, 6),
                                 'basis': 'estimate', 'detail': {**detail, 'backfilled': True}}, ensure_ascii=False) + '\n')
    total = sum(l[3] for l in lines)
    print(f'{path}: {len(lines)} estimated lines, ${total:.2f} (takes still on disk only)')


if __name__ == '__main__':
    import sys
    if len(sys.argv) == 3 and sys.argv[1] == 'backfill':
        backfill(sys.argv[2])
    else:
        raise SystemExit('usage: python3 tools/costs.py backfill videos/<slug>')
