import assert from 'node:assert/strict';
import test from 'node:test';
import { isIsoDate, isoDate } from './common';

test('isIsoDate accepts real dates only', () => {
  for (const value of ['2026-12-01', '2024-02-29', '0001-01-01']) assert.equal(isIsoDate(value), true, value);
  for (const value of ['2026-02-30', '2025-02-29', '2026-13-01', '0000-01-01', '2026-1-01', '2026-12-01T00:00', '']) {
    assert.equal(isIsoDate(value), false, value);
  }
});

test('isoDate keeps each schema its own messages', () => {
  const schema = isoDate('Tanggal tidak valid', 'Format salah');
  assert.equal(schema.safeParse('2026-12-01').success, true);
  assert.equal(schema.safeParse('2026-1-1').error?.issues[0].message, 'Format salah');
  assert.equal(schema.safeParse('2026-02-30').error?.issues[0].message, 'Tanggal tidak valid');
});
