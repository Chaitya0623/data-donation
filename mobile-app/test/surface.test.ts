/// <reference types="node" />
// Tab bars as Instagram and YouTube exposed them on 2026-12-06.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { toUploadItem } from '../src/core/payload.ts';
import { mergeSightings } from '../src/core/sightings.ts';
import { detectSurface } from '../src/core/surface.ts';
import type { Snapshot, SnapshotNode } from '../src/core/types.ts';

const tab = (fields: Omit<SnapshotNode, 'b'>): SnapshotNode => ({ ...fields, b: [0, 2211, 270, 2337] });
const snapshot = (app: string, nodes: SnapshotNode[]): Snapshot => ({ v: 1, app, at: 0, screen: 'Main', nodes });

test('instagram: Home and Reels tabs', () => {
  const ig = 'com.instagram.android';
  assert.equal(detectSurface(snapshot(ig, [tab({ id: 'feed_tab', d: 'Home', s: 1 }), tab({ id: 'clips_tab', d: 'Reels' })])), 'home');
  assert.equal(detectSurface(snapshot(ig, [tab({ id: 'feed_tab', d: 'Home' }), tab({ id: 'clips_tab', d: 'Reels', s: 1 })])), 'reels');
  assert.equal(detectSurface(snapshot(ig, [tab({ id: 'feed_tab', d: 'Home' })])), undefined);
});

test('youtube: selected tab, and Up next under a player', () => {
  const yt = 'com.google.android.youtube';
  assert.equal(detectSurface(snapshot(yt, [tab({ d: 'Home', s: 1 }), tab({ d: 'Shorts' })])), 'home');
  assert.equal(detectSurface(snapshot(yt, [tab({ d: 'Home' }), tab({ d: 'Shorts', s: 1 })])), 'shorts');
  assert.equal(detectSurface(snapshot(yt, [tab({ d: 'Subscriptions', s: 1 })])), 'subscriptions');
  assert.equal(
    detectSurface(snapshot(yt, [{ id: 'watch_player', d: 'Video player', b: [0, 63, 1080, 670] }, tab({ d: 'Home', s: 1 })])),
    'up_next',
  );
});

test('upload: surface is sent, except Subscriptions', () => {
  const base = { platform: 'instagram' as const, authorHandle: 'nasa', text: 'Moon', isSponsored: false, seenAt: 0 };
  const [reels] = mergeSightings([], [{ ...base, surface: 'reels' }]);
  assert.equal(toUploadItem(reels).surface, 'reels');
  const [subs] = mergeSightings([], [{ ...base, surface: 'subscriptions' }]);
  assert.equal('surface' in toUploadItem(subs), false);
});

test('labelled tabs: X, Facebook, TikTok, LinkedIn', () => {
  assert.equal(detectSurface(snapshot('com.twitter.android', [tab({ d: 'For you', s: 1 }), tab({ d: 'Following' })])), 'for_you');
  assert.equal(detectSurface(snapshot('com.twitter.android', [tab({ d: 'For you' }), tab({ d: 'Following', s: 1 })])), 'following');
  assert.equal(detectSurface(snapshot('com.facebook.katana', [tab({ d: 'Home, tab 1 of 6', s: 1 })])), 'home');
  assert.equal(detectSurface(snapshot('com.facebook.katana', [tab({ d: 'Reels, tab 2 of 6', s: 1 })])), 'reels');
  // TikTok: the top tab wins over the bottom Home tab.
  assert.equal(
    detectSurface(snapshot('com.zhiliaoapp.musically', [tab({ d: 'Home', s: 1 }), tab({ d: 'Following', s: 1 })])),
    'following',
  );
  assert.equal(detectSurface(snapshot('com.ss.android.ugc.trill', [tab({ d: 'For You', s: 1 })])), 'for_you');
  assert.equal(detectSurface(snapshot('com.linkedin.android', [tab({ d: 'Video', s: 1 })])), 'video');
  assert.equal(detectSurface(snapshot('com.linkedin.android', [tab({ d: 'Home' })])), undefined);
});

test('upload: Following is never sent', () => {
  const base = { platform: 'x' as const, authorHandle: 'nasa', text: 'Moon', isSponsored: false, seenAt: 0 };
  const [following] = mergeSightings([], [{ ...base, surface: 'following' }]);
  assert.equal('surface' in toUploadItem(following), false);
  const [forYou] = mergeSightings([], [{ ...base, surface: 'for_you' }]);
  assert.equal(toUploadItem(forYou).surface, 'for_you');
});

test('youtube 21.47: the "Subs" top tab on Home is Subscriptions', () => {
  const yt = 'com.google.android.youtube';
  const chip = (d: string, s?: 1): SnapshotNode => ({ id: 'tabs_bar_text_tab_view', d, ...(s ? { s } : {}), b: [0, 200, 200, 260] });
  assert.equal(detectSurface(snapshot(yt, [chip('Home'), chip('Subs', 1), tab({ d: 'Home', s: 1 })])), 'subscriptions');
  assert.equal(detectSurface(snapshot(yt, [chip('Home', 1), chip('Subs'), tab({ d: 'Home', s: 1 })])), 'home');
});

test('labelled tabs: Reddit, Truth Social', () => {
  const tab = (fields: Omit<SnapshotNode, 'b'>): SnapshotNode => ({ ...fields, b: [0, 2000, 200, 2100] });
  const at = (app: string, nodes: SnapshotNode[]): Snapshot => ({ v: 1, app, at: 0, screen: 'MainActivity', nodes });
  assert.equal(detectSurface(at('com.reddit.frontpage', [tab({ d: 'Home', s: 1 })])), 'home');
  assert.equal(detectSurface(at('com.reddit.frontpage', [tab({ t: 'Popular', s: 1 })])), 'popular');
  assert.equal(detectSurface(at('com.reddit.frontpage', [tab({ d: 'Inbox', s: 1 })])), undefined);
  assert.equal(detectSurface(at('com.truthsocial.android.app', [tab({ d: 'Following', s: 1 })])), 'following');
});
