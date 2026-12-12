/// <reference types="node" />
// Instagram on iOS. SYNTHETIC: rows of recognised text laid out as Instagram
// shows them, not a captured screen. Replace with real fixtures once tested.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseInstagramOcr } from '../src/core/instagram-ocr.ts';
import type { Snapshot, SnapshotNode } from '../src/core/types.ts';

const HOUR = 3_600_000;
const SEEN = Date.UTC(2026, 11, 12, 12);
let y = 200;
const line = (t: string, gapBefore = 16): SnapshotNode => {
  y += gapBefore;
  const node: SnapshotNode = { t, b: [40, y, 900, y + 40] };
  y += 40;
  return node;
};
const snapshot = (nodes: SnapshotNode[]): Snapshot => ({ v: 1, app: 'ocr:instagram', at: SEEN, screen: 'broadcast', size: [1170, 2532], nodes });

test('instagram ocr: header, media gap, likes, caption, comments, age', () => {
  y = 200;
  const posts = parseInstagramOcr(
    snapshot([
      line('natgeo'),
      line('Sponsored', 4),
      line('Liked by friend.name and 1,233 others', 1200),
      line('natgeo A view of the reef at dawn, taken from'),
      line('the research boat… more'),
      line('View all 56 comments'),
      line('2 hours ago'),
    ]),
  );
  assert.equal(posts.length, 1);
  const [post] = posts;
  assert.equal(post.authorHandle, 'natgeo');
  assert.equal(post.isSponsored, true);
  assert.equal(post.text, 'A view of the reef at dawn, taken from\nthe research boat');
  assert.deepEqual(post.metrics, { likes: 1233, comments: 56 });
  assert.equal(post.postedAt, SEEN - 2 * HOUR);
  // "Liked by" names a connection: never kept.
  assert.equal(JSON.stringify(post).includes('friend.name'), false);
});

test('instagram ocr: a caption whose header scrolled away', () => {
  y = 200;
  const posts = parseInstagramOcr(snapshot([line('4,512 likes'), line('nasa Liftoff! The crew is on the way.'), line('1 day ago')]));
  assert.equal(posts.length, 1);
  assert.equal(posts[0].authorHandle, 'nasa');
  assert.equal(posts[0].text, 'Liftoff! The crew is on the way.');
});

test('instagram ocr: a one-word row followed by more text is not a header', () => {
  y = 200;
  assert.deepEqual(parseInstagramOcr(snapshot([line('tonight'), line('more words here')])), []);
});
