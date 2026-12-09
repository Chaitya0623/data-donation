/// <reference types="node" />
// Reddit. SYNTHETIC: built from the labels Reddit gives screen readers,
// not from a captured screen. Replace with real fixtures once captures exist.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseReddit } from '../src/core/reddit.ts';
import type { Snapshot, SnapshotNode } from '../src/core/types.ts';

const HOUR = 3_600_000;
const SEEN = Date.UTC(2026, 11, 9, 12);
let y = 200;
const row = (fields: Omit<SnapshotNode, 'b'>): SnapshotNode => ({ ...fields, b: [40, (y += 40), 1040, y + 36] });
const snapshot = (nodes: SnapshotNode[]): Snapshot => ({ v: 1, app: 'com.reddit.frontpage', at: SEEN, screen: 'MainActivity', nodes });

test('reddit: a community post and a promoted post', () => {
  y = 200;
  const posts = parseReddit(
    snapshot([
      row({ t: 'r/AskHistorians' }),
      row({ t: '• 5h' }),
      row({ t: 'Join' }),
      row({ t: 'How did medieval towns handle fresh water?' }),
      row({ t: 'I have been reading about aqueducts and wondered about smaller towns.' }),
      row({ d: 'Image' }),
      row({ d: 'Upvote, 1.2k' }),
      row({ d: 'Downvote' }),
      row({ t: '45 comments' }),
      row({ d: 'Share' }),
      row({ t: 'u/AcmeCloud • Promoted' }),
      row({ t: 'Cut your hosting bill in half. Start a free trial today.' }),
      row({ t: 'acme.example/cloud' }),
      row({ t: 'Learn More' }),
      row({ d: 'Upvote, 12' }),
    ]),
  );
  assert.equal(posts.length, 2);
  const [post, ad] = posts;
  assert.equal(post.authorHandle, 'r/AskHistorians');
  assert.equal(post.text, 'How did medieval towns handle fresh water?');
  assert.equal(post.kind, 'photo');
  assert.equal(post.postedAt, SEEN - 5 * HOUR);
  assert.deepEqual(post.metrics, { likes: 1200, comments: 45 });
  assert.equal(post.isSponsored, false);

  assert.equal(ad.authorHandle, 'u/AcmeCloud');
  assert.equal(ad.isSponsored, true);
  assert.equal(ad.text, 'Cut your hosting bill in half. Start a free trial today.');
});

test('reddit: one merged card description', () => {
  y = 200;
  const [post] = parseReddit(
    snapshot([row({ d: 'r/pics, 3 hours ago, Sunset over the lake last night, 8.4k upvotes, 210 comments' })]),
  );
  assert.equal(post.authorHandle, 'r/pics');
  assert.equal(post.text, 'Sunset over the lake last night');
  assert.equal(post.postedAt, SEEN - 3 * HOUR);
  assert.deepEqual(post.metrics, { likes: 8400, comments: 210 });
});

test('reddit: a community name with no post (a sidebar link) gives nothing', () => {
  y = 200;
  assert.deepEqual(parseReddit(snapshot([row({ t: 'r/pics' }), row({ t: 'Join' })])), []);
});
