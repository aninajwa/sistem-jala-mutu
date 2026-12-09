import assert from 'node:assert/strict';
import test from 'node:test';
import { attachmentAvailability } from './attachmentAvailability';

const files = [{ key: 'a', fileKey: 'fa' }, { key: 'b', fileKey: 'fb' }];

test('on the server a listed file is available without downloading it', async () => {
  let downloads = 0;
  const result = await attachmentAvailability(files, true, async () => { downloads++; return null; });
  assert.deepEqual(result, { a: true, b: true });
  assert.equal(downloads, 0);
});

test('in this browser only a file that can be read is available', async () => {
  const result = await attachmentAvailability(files, false, async key => (key === 'fa' ? {} : null));
  assert.deepEqual(result, { a: true, b: false });
});
