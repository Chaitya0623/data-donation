/// <reference types="node" />
// TikTok. SYNTHETIC: built from the labels TikTok gives screen readers, not
// from a captured screen. Replace with real fixtures once captures exist.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseTikTok } from '../src/core/tiktok.ts';
import type { Snapshot, SnapshotNode } from '../src/core/types.ts';

const DAY = 86_400_000;
const SEEN = Date.UTC(2026, 11, 8, 12);
let y = 1400;
const row = (fields: Omit<SnapshotNode, 'b'>): SnapshotNode => ({ ...fields, b: [30, (y += 40), 900, y + 36] });
const snapshot = (nodes: SnapshotNode[]): Snapshot => ({ v: 1, app: 'com.zhiliaoapp.musically', at: SEEN, screen: 'MainActivity', nodes });

test('tiktok: one video with counts, sound and age', () => {
  y = 1400;
  const [post, ...rest] = parseTikTok(
    snapshot([
      row({ d: 'For You', s: 1 }),
      row({ d: 'Following' }),
      row({ d: 'Like video. 12.3K likes' }),
      row({ d: 'Read or add comments. 456 comments' }),
      row({ d: 'Add to Favorites. 1,234' }),
      row({ d: 'Share video. 789 shares' }),
      row({ t: '@cookwithmaya' }),
      row({ t: '2d ago' }),
      row({ t: 'Five-minute garlic noodles you can make tonight #recipe #easydinner' }),
      row({ t: 'Sound: original sound - cookwithmaya' }),
    ]),
  );
  assert.equal(rest.length, 0);
  assert.equal(post.authorHandle, 'cookwithmaya');
  assert.equal(post.text, 'Five-minute garlic noodles you can make tonight #recipe #easydinner');
  assert.equal(post.audio, 'original sound - cookwithmaya');
  assert.equal(post.kind, 'video');
  assert.equal(post.postedAt, SEEN - 2 * DAY);
  assert.deepEqual(post.metrics, { likes: 12300, comments: 456, shares: 789, saves: 1234 });
  assert.equal(post.isSponsored, false);
});

test('tiktok: an ad', () => {
  y = 1400;
  const [post] = parseTikTok(snapshot([row({ t: '@acmeshoes' }), row({ t: 'Sponsored' }), row({ t: 'Our lightest running shoe yet' })]));
  assert.equal(post.isSponsored, true);
});

test('tiktok: two authors on screen (a grid) give nothing', () => {
  y = 1400;
  assert.deepEqual(parseTikTok(snapshot([row({ t: '@one_person' }), row({ t: '@another.person' })])), []);
});

test('tiktok: a "Follow NAME" button is not the caption (seen on a phone)', () => {
  y = 1400;
  const [post] = parseTikTok(snapshot([row({ t: '@someone_new' }), row({ d: 'Follow someone_new' }), row({ d: 'Like video. 225 likes' })]));
  assert.equal(post.text, undefined);
});
