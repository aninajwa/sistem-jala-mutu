import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { parse } from 'yaml';

const spec = parse(await readFile(new URL('../openapi.yaml', import.meta.url), 'utf8'));
const routesDir = new URL('../src/routes/', import.meta.url);
const files = (await readdir(routesDir)).filter(name => name.endsWith('.ts') && !name.endsWith('.test.ts'));

const routes = [];
for (const name of files) {
  const source = await readFile(new URL(name, routesDir), 'utf8');
  for (const match of source.matchAll(/router\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]/g)) {
    routes.push(`${match[1]} ${match[2].replace(/:([A-Za-z_]+)/g, '{$1}')}`);
  }
}
const documented = Object.entries(spec.paths).flatMap(([path, item]) =>
  Object.keys(item).filter(method => ['get', 'post', 'put', 'patch', 'delete'].includes(method)).map(method => `${method} ${path}`));

test('every Express route is documented in openapi.yaml', () => {
  const missing = routes.filter(route => !documented.includes(route));
  assert.deepEqual(missing, []);
});

test('openapi.yaml documents no route that Express does not serve', () => {
  const extra = documented.filter(route => !routes.includes(route));
  assert.deepEqual(extra, []);
});

test('operation ids are unique', () => {
  const ids = Object.values(spec.paths).flatMap(item => Object.values(item).map(operation => operation?.operationId).filter(Boolean));
  assert.equal(ids.length, new Set(ids).size);
});
