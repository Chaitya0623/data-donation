/// <reference types="node" />
// Run with: npm test  (Node's built-in runner; Node strips the TypeScript types.)
//
// These fixtures are SYNTHETIC: they encode the layouts the parsers assume.
// Replace them with real screens shared from the app's Developer screen
// (test account only) as soon as you have them.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseSnapshot } from '../src/core/parse.ts';
import { BLOCKED_SCREEN, HINTS } from '../src/core/platforms.ts';
import type { Snapshot, SnapshotNode } from '../src/core/types.ts';

const at = Date.UTC(2026, 10, 29, 10, 0, 0);

function node(top: number, fields: Omit<SnapshotNode, 'b'>): SnapshotNode {
  return { ...fields, b: [0, top, 1080, top + 60] };
}

function snapshot(app: string, nodes: SnapshotNode[], screen = 'com.example.MainActivity'): Snapshot {
  return { v: 1, app, at, screen, nodes };
}

test('instagram: anchored posts by view id, ads and caption prefix', () => {
  const posts = parseSnapshot(
    snapshot('com.instagram.android', [
      node(100, { id: 'row_feed_photo_profile_name', t: 'natgeo' }),
      node(140, { id: 'secondary_label', t: 'Sponsored' }),
      node(900, { id: 'row_feed_textview_likes', t: '12,345 likes' }),
      node(960, { id: 'row_feed_comment_textview_layout', t: 'natgeo A snow leopard crosses the ridge at dawn.' }),
      node(1200, { id: 'row_feed_photo_profile_name', t: 'nasa' }),
      node(1900, { id: 'row_feed_comment_textview_layout', t: 'nasa Webb sees a new nursery of stars.' }),
    ]),
    HINTS.instagram,
    BLOCKED_SCREEN,
  );
  assert.equal(posts.length, 2);
  assert.deepEqual(
    posts.map((post) => [post.authorHandle, post.isSponsored, post.text]),
    [
      ['natgeo', true, 'A snow leopard crosses the ridge at dawn.'],
      ['nasa', false, 'Webb sees a new nursery of stars.'],
    ],
  );
});

test('x: separate handle text views', () => {
  const posts = parseSnapshot(
    snapshot('com.twitter.android', [
      node(100, { id: 'tweet_profile_name', t: 'Reuters' }),
      node(100, { t: '@Reuters' }),
      node(160, { id: 'tweet_content_text', t: 'Markets rally as inflation cools for a third month.' }),
      node(300, { t: '1,204' }),
      node(500, { t: '@someone_else' }),
      node(560, { id: 'tweet_content_text', t: 'Promoted post about a phone you might like.' }),
      node(700, { t: 'Promoted' }),
    ]),
    HINTS.x,
    BLOCKED_SCREEN,
  );
  assert.deepEqual(
    posts.map((post) => [post.authorHandle, post.isSponsored]),
    [
      ['Reuters', false],
      ['someone_else', true],
    ],
  );
  assert.equal(posts[0].text, 'Markets rally as inflation cools for a third month.');
  assert.equal(posts[0].authorName, 'Reuters');
});

test('x: whole-row content description fallback', () => {
  const posts = parseSnapshot(
    snapshot('com.twitter.android', [
      node(100, {
        d: 'BBC News (World) @BBCWorld Verified account · 2h Floods force thousands from their homes. 120 replies 900 reposts 3,400 likes',
      }),
    ]),
    HINTS.x,
    BLOCKED_SCREEN,
  );
  assert.equal(posts.length, 1);
  assert.equal(posts[0].authorHandle, 'BBCWorld');
  assert.equal(posts[0].authorName, 'BBC News (World)');
  assert.equal(posts[0].text, 'Floods force thousands from their homes.');
});

test('blocked screens yield nothing, even if they look like posts', () => {
  const posts = parseSnapshot(
    snapshot(
      'com.instagram.android',
      [node(100, { id: 'row_feed_photo_profile_name', t: 'friend' })],
      'com.instagram.direct.DirectThreadActivity',
    ),
    HINTS.instagram,
    BLOCKED_SCREEN,
  );
  assert.deepEqual(posts, []);
});

test('screens with no recognised author yield nothing', () => {
  const posts = parseSnapshot(
    snapshot('com.instagram.android', [
      node(100, { t: 'Home' }),
      node(200, { t: 'This is some long text that is not attached to any author.' }),
    ]),
    HINTS.instagram,
    BLOCKED_SCREEN,
  );
  assert.deepEqual(posts, []);
});

test('invalid handles are dropped', () => {
  const posts = parseSnapshot(
    snapshot('com.instagram.android', [node(100, { id: 'row_feed_photo_profile_name', t: 'Not A Handle!' })]),
    HINTS.instagram,
    BLOCKED_SCREEN,
  );
  assert.deepEqual(posts, []);
});

test('x: Grok, post-options and translation labels are not the post text (seen on a phone)', () => {
  const nodes = [
    { t: 'Jane', b: [40, 100, 300, 140] },
    { t: '@jane_doe', b: [320, 100, 500, 140] },
    { t: '· 2h', b: [520, 100, 600, 140] },
    { d: 'Explain this post with Grok', b: [900, 100, 960, 140] },
    { t: 'Translated from Turkish', b: [40, 150, 600, 190] },
    { t: 'The bridge reopened this morning after repairs… Show more', b: [40, 200, 1000, 240] },
  ] as SnapshotNode[];
  const [post] = parseSnapshot({ v: 1, app: 'com.twitter.android', at: 0, screen: 'MainActivity', nodes }, HINTS.x, BLOCKED_SCREEN);
  assert.equal(post.text, 'The bridge reopened this morning after repairs');
});
