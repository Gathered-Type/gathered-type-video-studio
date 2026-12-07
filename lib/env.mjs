// The subset of .env syntax used by Gladframe: NAME=value, optional quotes and comments.
import fs from 'node:fs';

export function parseEnv(text) {
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    const raw = match[2];
    const quoted = /^(['"])(.*?)\1\s*(?:#.*)?$/.exec(raw);
    values[match[1]] = quoted ? quoted[2] : raw.replace(/(^|\s+)#.*$/, '').trim();
  }
  return values;
}

export function readEnvFile(file) {
  try { return parseEnv(fs.readFileSync(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
}
