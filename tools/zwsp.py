"""Check a composition's on-screen text against its article: list every line that isn't in the article (our own
wording, for a native reader to check) and, for Khmer, copy the article's zero-width spaces (U+200B, its word
boundaries) into the text.

    python3 tools/zwsp.py videos/<slug>            # rewrites videos/<slug>/index.html in place
    python3 tools/zwsp.py videos/<slug> --json     # the same, and prints {"marked": n, "missing": [...]} (the editor)
    python3 tools/zwsp.py videos/<slug> "<text>"   # just print the marked version of one line ("|" = boundary)

Every text node in the HTML body, and every string in the text of the page's JSON block (lib/video.js), written in
the page's language (its script: Khmer, Thai, Latin…) is looked up in article.json. One that appears there gets the
article's exact text, zero-width spaces included, so the browser can only wrap between Khmer words and
tools/readcheck.mjs can check line breaks. One that doesn't is left alone and reported. Web addresses are skipped.
"""
import json
import re
import sys

ZW = '​'
# the script each language is written in (lib/reading.js profiles); anything else is Latin
SCRIPTS = {'km': '[ក-៿]', 'th': '[฀-๿]', 'zh': '[一-鿿]', 'ja': '[぀-ヿ一-鿿]',
           'ko': '[가-힯]', 'hi': '[ऀ-ॿ]', 'bn': '[ঀ-৿]'}
LATIN = '[A-Za-zÀ-ɏḀ-ỿ]'
WEB = re.compile(r'^(https?://)?[\w-]+(\.[\w-]+)+(/\S*)?$')


def script_of(html, art):
    """The page's language (its JSON block's "language", else <html lang>), else the article's main script."""
    m = BLOCK.search(html)
    lang = ''
    try:
        lang = json.loads(m.group(2)).get('language', '') if m else ''
    except ValueError:
        pass
    lang = lang or (re.search(r'<html[^>]*\blang=["\']([^"\']+)', html) or [None, ''])[1]
    base = lang.split('-')[0].lower()
    if base in SCRIPTS:
        return re.compile(SCRIPTS[base])
    if base:
        return re.compile(LATIN)
    counts = {k: len(re.findall(v, art)) for k, v in SCRIPTS.items()}
    best = max(counts, key=counts.get)
    return re.compile(SCRIPTS[best]) if counts[best] > len(re.findall(LATIN, art)) else re.compile(LATIN)


def ours(seg, script):
    """A line in the page's language that people read (not a web address or a number)."""
    core = seg.replace(ZW, '').strip()
    return len(script.findall(core)) >= (2 if script.pattern == LATIN else 1) and not WEB.match(core)


def load(d):
    art = json.load(open(f'{d}/article.json'))['article']
    plain, index = [], []                 # plain text and, for each plain char, its index in art
    for i, ch in enumerate(art):
        if ch != ZW:
            plain.append(ch)
            index.append(i)
    return art, ''.join(plain), index


def mark(seg, art, plain, index):
    bare = seg.replace(ZW, '')
    core = bare.strip()
    if not core:
        return None
    k = plain.find(core)
    if k < 0:
        return None
    a, b = index[k], index[k + len(core) - 1] + 1
    return bare[:len(bare) - len(bare.lstrip())] + art[a:b] + bare[len(bare.rstrip()):]


BLOCK = re.compile(r'(<script type="application/json" id="video">\n?)(.*?)(\n?</script>)', re.S)


def main():
    d = sys.argv[1]
    as_json = '--json' in sys.argv
    args = [a for a in sys.argv[2:] if a != '--json']
    art, plain, index = load(d)
    if args:
        for t in args:
            m = mark(t, art, plain, index)
            print((m or t + '   (not found in article)').replace(ZW, '|'))
        return
    path = f'{d}/index.html'
    html = open(path).read()
    own = script_of(html, art)          # the page's own script
    head, body = html.split('<body>', 1)
    body_markup, script = body.split('<script', 1) if '<script' in body else (body, '')
    marked, missing = 0, []

    def repl(mo):
        nonlocal marked
        seg = mo.group(1)
        if not ours(seg, own):
            return mo.group(0)
        m = mark(seg, art, plain, index)
        if m is None:
            missing.append(seg.strip())
            return mo.group(0)
        if m != seg:
            marked += 1
        return '>' + m + '<'

    body_markup = re.sub(r'>([^<>]+)<', repl, body_markup)

    def walk(v):                      # the JSON block's text: strings, lists of lines, nested objects
        nonlocal marked
        if isinstance(v, str):
            if not ours(v, own):
                return v
            m = mark(v, art, plain, index)
            if m is None:
                missing.append(v.replace(ZW, '').strip())
                return v
            marked += m != v
            return m
        if isinstance(v, list):
            return [walk(x) for x in v]
        if isinstance(v, dict):
            return {k: walk(x) for k, x in v.items()}
        return v

    def block(mo):
        data = json.loads(mo.group(2))
        data['text'] = walk(data.get('text', {}))
        return mo.group(1) + json.dumps(data, indent=2, ensure_ascii=False) + mo.group(3)

    script = BLOCK.sub(block, '<script' + script)[len('<script'):] if script else script   # the block's own <script is part of the match
    new = head + '<body>' + body_markup + ('<script' + script if script else '')
    if new != html:                   # don't touch an unchanged file (the editor watches it)
        open(path, 'w').write(new)
    if as_json:
        print(json.dumps({'marked': marked, 'missing': list(dict.fromkeys(missing))}, ensure_ascii=False))
        return
    print(f'{path}: marked {marked} text node(s) with the article\'s word boundaries')
    if missing:
        print('not in the article (our own wording - have a native reader check these):')
        for m in dict.fromkeys(missing):
            print('  ', m)


if __name__ == '__main__':
    main()
