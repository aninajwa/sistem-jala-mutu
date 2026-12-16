import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv } from './csv';

test('reads delimiter, quotes, BOM and source line numbers', () => {
  assert.deepEqual(parseCsv('﻿paket_id;catatan\r\n3;"a;b ""c""\nd"\r\n\r\n3;x\r\n'), {
    headers: ['paket_id', 'catatan'],
    records: [{ line: 2, cells: ['3', 'a;b "c"\nd'] }, { line: 5, cells: ['3', 'x'] }],
  });
  assert.deepEqual(parseCsv('a\tb\n1\t2').headers, ['a', 'b']);
});

test('refuses files that are not a usable table', () => {
  for (const [text, message] of [
    ['a,b', /sedikitnya satu baris/], ['a,b\n"1,2', /belum ditutup/], ['a,b\n"1"x,2', /Pemisah/], ['a,b\n1"2,3', /kutip tidak sah/],
    ['a\0,b\n1,2', /UTF-8/], [`${'a,'.repeat(128)}b\n1`, /128 kolom/], [`a,b\n${'1,2\n'.repeat(10_001)}`, /10\.000 baris/],
  ] as const) assert.throws(() => parseCsv(text), message);
});
