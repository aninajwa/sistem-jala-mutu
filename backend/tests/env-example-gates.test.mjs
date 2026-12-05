import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';

// A fresh clone copies .env copy.example to .env: every setting the code reads must be listed there, so nobody has
// to guess a gate after a pull. The code stays fail-closed (a missing line is "off"); the example holds no secrets.
const envExample = await readFile(new URL('../.env copy.example', import.meta.url), 'utf8');

async function sources(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(entries.map(entry => {
    const path = new URL(entry.name + (entry.isDirectory() ? '/' : ''), dir);
    return entry.isDirectory() ? sources(path) : entry.name.endsWith('.ts') ? [path] : [];
  }));
  return files.flat();
}

test('every setting the code reads is listed in .env copy.example', async () => {
  const names = new Set();
  for (const file of await sources(new URL('../src/', import.meta.url))) {
    for (const match of (await readFile(file, 'utf8')).matchAll(/process\.env\.([A-Z0-9_]+)/g)) names.add(match[1]);
  }
  assert.ok(names.size > 20, `only ${names.size} settings found`);
  const missing = [...names].filter(name => !new RegExp(`^${name}=`, 'm').test(envExample));
  assert.deepEqual(missing, []);
  // Feature gates are written as true or false, never left to guess.
  const gates = [...envExample.matchAll(/^([A-Z0-9_]+(?:_RPCS?|_ENABLED|_APPROVED|_INSTALLED|_ACCEPTED))=(.*?)\r?$/gm)];
  assert.ok(gates.length > 20, `only ${gates.length} gates listed`);
  assert.deepEqual(gates.filter(([, , value]) => !['true', 'false'].includes(value)).map(([line]) => line), []);
});

test('.env copy.example holds no key', () => {
  assert.match(envExample, /^SUPABASE_PUBLISHABLE_KEY=\r?$/m);
  assert.doesNotMatch(envExample, /service_role|sb_secret_|eyJ[A-Za-z0-9_-]{20,}/);
});
