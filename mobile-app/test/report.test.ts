/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildReport, recommendedShare, shareText } from '../src/core/report.ts';
import type { Sighting } from '../src/core/types.ts';

const NOW = Date.UTC(2026, 11, 6, 12);
const HOUR = 3_600_000;
let counter = 0;

function sighting(fields: Partial<Sighting>): Sighting {
  counter += 1;
  return {
    platform: 'instagram',
    authorHandle: 'nasa',
    isSponsored: false,
    seenAt: NOW - HOUR,
    key: `k${counter}`,
    firstSeenAt: NOW - HOUR,
    lastSeenAt: NOW - HOUR,
    timesSeen: 1,
    status: 'local',
    ...fields,
  };
}

const feed: Sighting[] = [
  ...Array.from({ length: 4 }, () => sighting({ authorHandle: 'nasa', authorName: 'NASA', surface: 'home', kind: 'photo' })),
  ...Array.from({ length: 6 }, (_, index) =>
    sighting({ authorHandle: `creator${index}`, surface: 'home', kind: 'video', suggested: true, postedAt: NOW - 3 * HOUR }),
  ),
  sighting({ authorHandle: 'wealth', surface: 'reels', kind: 'reel', metrics: { likes: 911_084 } }),
  sighting({ authorHandle: 'oakleymeta', isSponsored: true, surface: 'home', kind: 'photo' }),
  sighting({ platform: 'youtube', authorHandle: 'Reuters', authorName: 'Reuters', surface: 'home', kind: 'video', metrics: { views: 73_000 } }),
  // Seen eight days ago: outside "week", inside "all".
  sighting({ authorHandle: 'old', firstSeenAt: NOW - 8 * 24 * HOUR, lastSeenAt: NOW - 8 * 24 * HOUR }),
];

test('totals, top accounts and ads for the week', () => {
  const report = buildReport(feed, 'week', NOW);
  assert.equal(report.posts, 13);
  assert.equal(report.accounts, 10);
  assert.deepEqual(report.byPlatform, [
    { platform: 'instagram', posts: 12 },
    { platform: 'youtube', posts: 1 },
  ]);
  assert.deepEqual(report.topAccounts[0], { platform: 'instagram', handle: 'nasa', name: 'NASA', posts: 4 });
  assert.equal(report.ads.posts, 1);
  assert.equal(report.ads.advertisers[0].handle, 'oakleymeta');
  assert.equal(report.topAccounts.some((account) => account.handle === 'oakleymeta'), false);
  assert.equal(buildReport(feed, 'all', NOW).posts, 14);
});

test('recommended share counts only Instagram feed posts whose header was read', () => {
  const report = buildReport(feed, 'week', NOW);
  // 4 nasa + 6 suggested creators; the reel and the ad are left out.
  assert.deepEqual(report.recommended, { suggested: 6, known: 10 });
  assert.equal(recommendedShare(report), 60);
  assert.equal(recommendedShare(buildReport(feed.slice(0, 3), 'week', NOW)), undefined);
});

test('most viewed, most liked and median age', () => {
  const report = buildReport(feed, 'week', NOW);
  assert.equal(report.mostViewed?.authorHandle, 'Reuters');
  assert.equal(report.mostLiked?.authorHandle, 'wealth');
  // Six posts first seen two hours after posting.
  assert.equal(report.medianAgeHours, 2);
});

test('share text is plain and says where it came from', () => {
  const text = shareText(buildReport(feed, 'week', NOW));
  assert.match(text, /^What my feed showed me this week: 13 posts from 10 accounts\./);
  assert.match(text, /60% of my Instagram Home feed came from accounts I don't follow\./);
  assert.match(text, /Shown most: @nasa \(4\)/);
  assert.match(text, /in testing/);
});

test('an empty phone gives an empty report', () => {
  const report = buildReport([], 'week', NOW);
  assert.equal(report.posts, 0);
  assert.equal(report.mostViewed, undefined);
  assert.equal(report.mostLiked, undefined);
  assert.equal(report.medianAgeHours, undefined);
});
