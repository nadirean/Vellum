import assert from 'node:assert/strict';
import test from 'node:test';

import { formatTime } from '@utils/time.ts';

void test('formatTime handles zero, minutes, and hours', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(1000), '0:01');
  assert.equal(formatTime(61_000), '1:01');
  assert.equal(formatTime(3_661_000), '1:01:01');
});

void test('formatTime normalizes invalid and negative values', () => {
  assert.equal(formatTime(-1), '0:00');
  assert.equal(formatTime(Number.NaN), '0:00');
  assert.equal(formatTime(Number.POSITIVE_INFINITY), '0:00');
});
