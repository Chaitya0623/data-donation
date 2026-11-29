/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { scrub } from '../src/core/arbiter.ts';
import { chunk, isEligible, toUploadItem } from '../src/core/payload.ts';
import { mergeSightings } from '../src/core/sightings.ts';
import type { ParsedPost } from '../src/core/types.ts';

const base: ParsedPost = {
  platform: 'x',
  authorHandle: 'Reuters',
  text: 'Markets rally as inflation cools',
  isSponsored: false,
  seenAt: Date.UTC(2026, 10, 29, 10, 0, 30),
};

test('merging the same post twice counts it once', () => {
  const once = mergeSightings([], [base]);
  const twice = mergeSightings(once, [{ ...base, seenAt: base.seenAt + 5_000 }]);
  assert.equal(twice.length, 1);
  assert.equal(twice[0].timesSeen, 2);
  assert.equal(twice[0].lastSeenAt, base.seenAt + 5_000);
});

test('a truncated caption and its full reading merge, keeping the longer text', () => {
  const short = mergeSightings([], [{ ...base, text: 'Markets rally as inflation cools for a… more' }]);
  const full = mergeSightings(short, [{ ...base, text: 'Markets rally as inflation cools for a third month.' }]);
  assert.equal(full.length, 1);
  assert.equal(full[0].text, 'Markets rally as inflation cools for a third month.');
});

test('different authors stay separate', () => {
  const merged = mergeSightings([], [base, { ...base, authorHandle: 'AP' }]);
  assert.equal(merged.length, 2);
});

test('only authors reported exactly public are eligible; unknown is private', () => {
  const [sighting] = mergeSightings([], [base]);
  assert.equal(isEligible(sighting, { authorIsPrivate: false }), true);
  assert.equal(isEligible(sighting, { authorIsPrivate: true }), false);
  assert.equal(isEligible(sighting, { authorIsPrivate: null }), false);
  assert.equal(isEligible(sighting, undefined), false);
  assert.equal(isEligible({ ...sighting, status: 'excluded' }, { authorIsPrivate: false }), false);
});

test('the upload item carries only named fields and a minute-rounded time', () => {
  const [sighting] = mergeSightings([], [base]);
  const item = toUploadItem(sighting);
  assert.deepEqual(Object.keys(item).sort(), [
    'authorHandle',
    'authorIsPrivate',
    'isSponsored',
    'itemId',
    'platform',
    'seenAt',
    'text',
  ]);
  assert.equal(item.seenAt, '2026-11-29T10:00:00.000Z');
  assert.equal(item.authorIsPrivate, false);
  assert.equal('timesSeen' in item, false);
});

test('chunk splits into groups', () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
});

test('error messages never show the key or pairing code', () => {
  assert.equal(scrub('bad key sk_live_123 for K7Q2-M9XD', ['sk_live_123', 'K7Q2-M9XD']), 'bad key [hidden] for [hidden]');
});
