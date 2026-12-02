import test from 'node:test';
import assert from 'node:assert/strict';
import { actionCount, badgeText } from './serverNotificationCount';

test('badge counts open tasks only, not finished packages', () => {
  assert.equal(actionCount([{ nada: 'action' }, { nada: 'danger' }, { nada: 'success' }, { nada: 'warning' }]), 3);
  assert.equal(actionCount('bad'), 0);
});

test('badge text hides zero and caps at 99+', () => {
  assert.equal(badgeText(0), '');
  assert.equal(badgeText(7), '7');
  assert.equal(badgeText(120), '99+');
});
