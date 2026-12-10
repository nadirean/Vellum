import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bookPositionMs,
  findChapterAtBookPosition,
  isTimelineComplete,
  progressPercent,
  totalDurationMs,
} from '@utils/timeline.ts';

void test('totalDurationMs ignores unknown and zero durations', () => {
  assert.equal(totalDurationMs([1000, null, 2000, 0]), 3000);
  assert.equal(totalDurationMs([]), 0);
});

void test('isTimelineComplete requires every chapter to have a positive duration', () => {
  assert.equal(isTimelineComplete([1000, 2000]), true);
  assert.equal(isTimelineComplete([1000, null]), false);
  assert.equal(isTimelineComplete([1000, 0]), false);
  assert.equal(isTimelineComplete([]), false);
});

void test('bookPositionMs is unavailable while the timeline is incomplete', () => {
  assert.equal(bookPositionMs(1, 500, [1000, null]), null);
});

void test('bookPositionMs sums previous chapters and clamps the index', () => {
  assert.equal(bookPositionMs(0, 250, [1000, 2000]), 250);
  assert.equal(bookPositionMs(1, 250, [1000, 2000]), 1250);
  assert.equal(bookPositionMs(99, 250, [1000, 2000]), 1250);
  assert.equal(bookPositionMs(-1, 250, [1000, 2000]), 250);
  assert.equal(bookPositionMs(1, 9999, [1000, 2000]), 3000);
});

void test('progressPercent clamps to 0–100 and rejects unknown totals', () => {
  assert.equal(progressPercent(500, 1000), 50);
  assert.equal(progressPercent(-10, 1000), 0);
  assert.equal(progressPercent(2000, 1000), 100);
  assert.equal(progressPercent(100, 0), null);
});

void test('findChapterAtBookPosition resolves chapter boundaries', () => {
  const durations = [1000, 2000, 500];
  assert.deepEqual(findChapterAtBookPosition(durations, 0), { index: 0, positionMs: 0 });
  assert.deepEqual(findChapterAtBookPosition(durations, 999), { index: 0, positionMs: 999 });
  assert.deepEqual(findChapterAtBookPosition(durations, 1000), { index: 1, positionMs: 0 });
  assert.deepEqual(findChapterAtBookPosition(durations, 2500), { index: 1, positionMs: 1500 });
  assert.deepEqual(findChapterAtBookPosition(durations, 3000), { index: 2, positionMs: 0 });
  assert.deepEqual(findChapterAtBookPosition(durations, 9999), { index: 2, positionMs: 500 });
  assert.equal(findChapterAtBookPosition([1000, null], 500), null);
});
