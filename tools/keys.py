"""API keys and settings for the generators: $NAME, then .env in the repo root.

Set GLADFRAME_ENV_FILE to read one additional env file. Values are never printed.
"""
import os
import re
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENV_FILES = [os.path.join(REPO, '.env')]
EXTRA_ENV = os.environ.get('GLADFRAME_ENV_FILE')
if EXTRA_ENV:
    ENV_FILES.append(os.path.abspath(os.path.expanduser(EXTRA_ENV)))


def parse_env(text):
    values = {}
    for line in text.splitlines():
        match = re.match(r'^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$', line)
        if not match:
            continue
        raw = match[2]
        quoted = re.match(r'''^(['"])(.*?)\1\s*(?:#.*)?$''', raw)
        values[match[1]] = quoted[2] if quoted else re.sub(r'(^|\s+)#.*$', '', raw).strip()
    return values


def get(name, required=True):
    value = os.environ.get(name)
    if value:
        return value
    for path in ENV_FILES:
        if os.path.exists(path):
            with open(path) as fh:
                value = parse_env(fh.read()).get(name)
                if value:
                    return value
    if required:
        sys.exit(f'{name} not found: export it or put it in .env (see .env.example)')
    return None
