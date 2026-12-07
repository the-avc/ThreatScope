import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const fixturesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

/** Loads a saved real Cloudflare response (a fresh copy each call, so tests can mutate it). */
export function fixture(name: string): unknown {
  return JSON.parse(readFileSync(path.join(fixturesDir, `${name}.json`), 'utf8'));
}

/** Like `fixture` but typed loosely for building variants in tests. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mutableFixture(name: string): any {
  return fixture(name);
}
