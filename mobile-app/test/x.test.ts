/// <reference types="node" />
// X (com.twitter.android). The layouts follow screens captured on a real
// phone on 2026-12-08, in tree order, keeping only public brand accounts.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Snapshot, SnapshotNode } from '../src/core/types.ts';
import { parseX } from '../src/core/x.ts';

const HOUR = 3_600_000;
const SEEN = Date.UTC(2026, 11, 8, 12);
// X's positions jump mid-scroll; the parser reads tree order, so bounds are dummies.
const n = (fields: Omit<SnapshotNode, 'b'>): SnapshotNode => ({ ...fields, b: [0, 0, 1080, 40] });
const snapshot = (nodes: SnapshotNode[]): Snapshot => ({ v: 1, app: 'com.twitter.android', at: SEEN, screen: 'com.x.android.main.MainActivity', nodes });

const actions = (reply?: string, repost?: string, like?: string, views?: string): SnapshotNode[] => [
  n({ d: 'Reply' }),
  ...(reply ? [n({ t: reply })] : []),
  n({ d: 'Repost' }),
  ...(repost ? [n({ t: repost })] : []),
  n({ d: 'Like' }),
  ...(like ? [n({ t: like })] : []),
  n({ d: 'Impressions' }),
  ...(views ? [n({ t: views })] : []),
  n({ d: 'Bookmark' }),
  n({ d: 'Share' }),
];

test('x: a post, a quote, a repost and an ad', () => {
  const posts = parseX(
    snapshot([
      // The end of a post above the screen: its counts are not anyone's.
      ...actions('67', '30', '997', '875K'),
      // A repost.
      n({ t: 'NIP cRR reposted' }),
      n({ d: 'NIP Rocket League' }),
      n({ t: 'NIP Rocket League' }),
      n({ d: 'Verified' }),
      n({ t: '@NIP_RL' }),
      n({ t: '· 2d' }),
      n({ d: 'Explain this post with Grok' }),
      n({ d: 'Post options' }),
      n({ t: 'CRR IS READY FOR THE CLUB KICK-OFF 😈' }),
      n({ d: 'Video' }),
      n({ d: 'Unmute' }),
      ...actions('2', '5', '197', '7.7K'),
      // A post quoting another: the quoted author is not the author.
      n({ d: 'Rocket League' }),
      n({ t: 'Rocket League' }),
      n({ d: 'Verified Business' }),
      n({ t: '@RocketLeague' }),
      n({ t: '· 1h' }),
      n({ d: 'Explain this post with Grok' }),
      n({ d: 'Post options' }),
      n({ t: 'Translated from French' }),
      n({ t: 'Show original' }),
      n({ t: 'How would you rate this kickoff? 👀' }),
      n({ t: 'mrmr' }),
      n({ t: '@livemrmr' }),
      n({ t: '· 2d' }),
      n({ t: 'top 25 list next?', id: 'nested_quote_body' }),
      ...actions('20', undefined, '74', '5.8K'),
      // An ad.
      n({ d: 'Starlink' }),
      n({ t: 'Starlink' }),
      n({ d: 'Verified Business' }),
      n({ d: 'SpaceX' }),
      n({ t: '@Starlink' }),
      n({ t: 'Ad' }),
      n({ d: 'Post options' }),
      n({ t: '$99 for the Mini Kit (previously $249). Experience fast, reliable in…' }),
      // Navigation.
      n({ d: 'Scroll to top', id: 'home_navigation_bar_title' }),
      n({ d: 'For you' }),
      n({ t: 'For you' }),
      n({ d: 'Following' }),
      n({ t: 'Following' }),
      n({ d: 'Notifications tab' }),
    ]),
  );
  assert.deepEqual(
    posts.map((post) => post.authorHandle),
    ['NIP_RL', 'RocketLeague', 'Starlink'],
  );
  const [nip, rl, ad] = posts;
  assert.equal(nip.authorName, 'NIP Rocket League');
  assert.equal(nip.text, 'CRR IS READY FOR THE CLUB KICK-OFF 😈');
  assert.equal(nip.kind, 'video');
  assert.equal(nip.verified, true);
  assert.equal(nip.postedLabel, '2d');
  assert.deepEqual(nip.metrics, { comments: 2, reposts: 5, likes: 197, views: 7700 });

  assert.equal(rl.text, 'How would you rate this kickoff? 👀');
  assert.equal(rl.postedAt, SEEN - HOUR);
  // A count X leaves out (zero) is recorded as 0.
  assert.deepEqual(rl.metrics, { comments: 20, reposts: 0, likes: 74, views: 5800 });

  assert.equal(ad.isSponsored, true);
  assert.equal(ad.authorName, 'Starlink');
  assert.equal(ad.postedLabel, undefined);
});

test('x: a header without an @handle is skipped', () => {
  const posts = parseX(
    snapshot([
      n({ d: 'Polymarket VALORANT' }),
      n({ t: 'Polymarket VALORANT' }),
      n({ d: 'Verified Business' }),
      n({ d: 'Polymarket' }),
      n({ t: '· 1d' }),
      n({ d: 'Explain this post with Grok' }),
      n({ d: 'Post options' }),
      n({ t: 'NEW: a new logo. Thoughts?' }),
    ]),
  );
  assert.deepEqual(posts, []);
});

test('x: a conversation (no post headers) gives no posts', () => {
  const posts = parseX(
    snapshot([
      n({ t: 'Jane' }),
      n({ t: '@jane_doe' }),
      n({ t: 'see you at 6?' }),
      n({ t: '· 2h' }),
      n({ d: 'Start a new message' }),
    ]),
  );
  assert.deepEqual(posts, []);
});
