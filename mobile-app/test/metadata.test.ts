/// <reference types="node" />
// Labels follow the formats Instagram and YouTube exposed on 2026-12-01.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseHeader, parseInstagram } from '../src/core/instagram.ts';
import { formatCount, parseCount, parseDuration, parsePostedAt } from '../src/core/metadata.ts';
import { toUploadItem } from '../src/core/payload.ts';
import { mergeSightings } from '../src/core/sightings.ts';
import type { Snapshot, SnapshotNode } from '../src/core/types.ts';
import { parseVideoMeta, parseYouTube } from '../src/core/youtube.ts';

const SEEN = Date.UTC(2026, 11, 1, 12, 0);
const HOUR = 3_600_000;

function node(top: number, fields: Omit<SnapshotNode, 'b'>): SnapshotNode {
  return { ...fields, b: [0, top, 1080, top + 60] };
}

function snapshot(app: string, nodes: SnapshotNode[]): Snapshot {
  return { v: 1, app, at: SEEN, screen: 'Main', nodes };
}

test('counts, durations and post ages', () => {
  assert.equal(parseCount('566K'), 566_000);
  assert.equal(parseCount('1.2 million'), 1_200_000);
  assert.equal(parseCount('26,683'), 26_683);
  assert.equal(parseCount('73 thousand'), 73_000);
  assert.equal(parseCount('no'), 0);
  assert.equal(parseCount('Like'), undefined);

  assert.equal(parseDuration('10 minutes, 28 seconds'), 628);
  assert.equal(parseDuration('1 hour, 2 minutes'), 3720);

  assert.equal(parsePostedAt('9 hours ago', SEEN), SEEN - 9 * HOUR);
  assert.equal(parsePostedAt('November 24', SEEN), Date.UTC(2026, 10, 24));
  assert.equal(parsePostedAt('December 30', Date.UTC(2027, 0, 2)), Date.UTC(2026, 11, 30));
  assert.equal(parsePostedAt('Live', SEEN), undefined);

  assert.equal(formatCount(911_084), '911K');
  assert.equal(formatCount(1_200_000), '1.2M');
});

test('youtube card: duration, verified, views, age', () => {
  assert.deepEqual(
    parseVideoMeta(
      "Ukraine's drone war spreads to Africa's Sahel | Reuters World News - 10 minutes, 28 seconds -  - Reuters, Verified - 73 thousand views - 1 day ago - play video",
      SEEN,
    ),
    {
      kind: 'video',
      verified: true,
      durationSec: 628,
      metrics: { views: 73_000 },
      postedLabel: '1 day ago',
      postedAt: SEEN - 24 * HOUR,
    },
  );
});

test('youtube live card: people watching, no duration', () => {
  assert.deepEqual(
    parseVideoMeta('LIVE: Hearing -  - Go to channel CNN-News18 - CNN-News18, Verified - 491 watching - Live - play video', SEEN),
    { kind: 'live', verified: true, metrics: { watching: 491 } },
  );
});

test('youtube short: likes from the like button', () => {
  const [post] = parseYouTube(
    snapshot('com.google.android.youtube', [
      node(1951, { d: 'Go to channel @Foeko' }),
      node(2057, { d: 'The Most Wholesome Gaming Moment Ever!' }),
      node(1189, { d: 'like this video along with 933 thousand other people' }),
    ]),
  );
  assert.equal(post.kind, 'short');
  assert.deepEqual(post.metrics, { likes: 933_000 });
});

test('instagram header: type, place and age', () => {
  assert.deepEqual(parseHeader('oakleymeta posted a photo in Whistler Village 1 day ago'), {
    handle: 'oakleymeta',
    kind: 'photo',
    location: 'Whistler Village',
    posted: '1 day ago',
  });
  assert.deepEqual(parseHeader('garyhershorn posted a carousel November 24'), {
    handle: 'garyhershorn',
    kind: 'carousel',
    location: undefined,
    posted: 'November 24',
  });
});

test('instagram feed post: suggested, counts, sound, collaborators', () => {
  const [post] = parseInstagram(
    snapshot('com.instagram.android', [
      node(400, { id: 'row_feed_photo_imageview', d: 'Suggested Reel by Facebook, 26,683 likes, 145 comments, 7 hours ago' }),
      node(400, { id: 'row_feed_profile_header', d: 'facebook posted a video 7 hours ago' }),
      node(400, { id: 'row_feed_photo_profile_name', t: 'facebook   and jackprobasco' }),
      node(466, { id: 'secondary_label', t: 'Pop Mage · Love Me Like You Do' }),
      node(1854, { id: 'row_feed_button_like', d: 'Like' }),
      node(1854, { t: '26.6K' }),
      node(1854, { id: 'row_feed_button_comment', d: 'Comment' }),
      node(1854, { t: '145' }),
      node(1854, { d: 'Repost' }),
      node(1854, { t: '1,041' }),
      node(1854, { id: 'row_feed_button_share', d: 'Send post. 6,102 shares. Button. Double tap to choose who to send this post to.' }),
      node(1854, { t: '6,102' }),
      node(1854, { id: 'row_feed_button_save', d: 'Add to Saved' }),
      node(1975, { t: 'facebook Love it when they comment… more' }),
      node(1975, { d: 'facebook' }),
      node(2035, { t: '7 hours ago', d: '7 hours ago' }),
    ]),
  );
  assert.deepEqual(post, {
    platform: 'instagram',
    authorHandle: 'facebook',
    authorName: 'Facebook',
    text: 'Love it when they comment…',
    isSponsored: false,
    seenAt: SEEN,
    kind: 'video',
    postedLabel: '7 hours ago',
    postedAt: SEEN - 7 * HOUR,
    suggested: true,
    audio: 'Pop Mage · Love Me Like You Do',
    collaborators: ['jackprobasco'],
    // The exact media-label counts are replaced by the button row's reading.
    metrics: { likes: 26_600, comments: 145, reposts: 1_041, shares: 6_102 },
  });
});

test('instagram reel: counts column, only when one reel fills the screen', () => {
  const counts = [
    node(1253, { id: 'like_count', t: 'Like number is 911084. View likes' }),
    node(1431, { id: 'comment_count', t: 'Comment number is 1408. View comments' }),
    node(1609, { id: 'repost_count', t: 'Reposted 70269 times' }),
    node(1787, { id: 'ufi_text_component', t: 'Reshare number is 136975' }),
    node(1965, { id: 'save_count', t: 'Save number is 197538' }),
  ];
  const [one] = parseInstagram(
    snapshot('com.instagram.android', [node(1994, { id: 'clips_author_username', t: 'wealth' }), ...counts]),
  );
  assert.deepEqual(one.metrics, { likes: 911_084, comments: 1_408, reposts: 70_269, shares: 136_975, saves: 197_538 });

  const two = parseInstagram(
    snapshot('com.instagram.android', [
      node(427, { id: 'clips_author_username', t: 'wealth' }),
      node(1993, { id: 'clips_author_username', t: 'wasted' }),
      ...counts,
    ]),
  );
  assert.deepEqual(two.map((post) => post.metrics), [undefined, undefined]);
});

test('merging keeps the first post age and the latest counts', () => {
  const base = { platform: 'instagram' as const, authorHandle: 'nasa', text: 'Moon', isSponsored: false };
  let sightings = mergeSightings([], [{ ...base, seenAt: SEEN, postedLabel: '1 hour ago', metrics: { likes: 100 } }]);
  sightings = mergeSightings(sightings, [{ ...base, seenAt: SEEN + 60_000, kind: 'photo', metrics: { likes: 120, comments: 4 } }]);
  assert.equal(sightings.length, 1);
  assert.equal(sightings[0].postedLabel, '1 hour ago');
  assert.equal(sightings[0].kind, 'photo');
  assert.deepEqual(sightings[0].metrics, { likes: 120, comments: 4 });
});

test('upload: metadata is sent, "suggested" is not', () => {
  const [sighting] = mergeSightings(
    [],
    [
      {
        platform: 'instagram',
        authorHandle: 'facebook',
        text: 'Love it',
        isSponsored: false,
        seenAt: SEEN + 59_000,
        kind: 'video',
        postedAt: SEEN - 7 * HOUR + 1_234,
        postedLabel: '7 hours ago',
        suggested: true,
        location: 'Menlo Park',
        collaborators: ['jackprobasco'],
        metrics: { likes: 26_683 },
      },
    ],
  );
  const item = toUploadItem(sighting) as Record<string, unknown>;
  assert.equal(item.kind, 'video');
  assert.equal(item.postedAt, new Date(SEEN - 7 * HOUR).toISOString());
  assert.equal(item.postedLabel, '7 hours ago');
  assert.equal(item.location, 'Menlo Park');
  assert.deepEqual(item.collaborators, ['jackprobasco']);
  assert.deepEqual(item.metrics, { likes: 26_683 });
  assert.equal('suggested' in item, false);
  assert.equal('timesSeen' in item, false);
});

test('reel: "Translate with AI" is not the caption', () => {
  const [post] = parseInstagram(
    snapshot('com.instagram.android', [
      node(1994, { id: 'clips_author_username', t: 'fundarizona' }),
      node(2050, { d: 'Translate with AI' }),
      node(2100, { d: 'Holiday food drive this Saturday …' }),
    ]),
  );
  assert.equal(post.text, 'Holiday food drive this Saturday…');
});

test('parsePostedAt: compact ages and short month names', () => {
  const seen = Date.UTC(2026, 11, 8, 12);
  assert.equal(parsePostedAt('13h', seen), seen - 13 * 3_600_000);
  assert.equal(parsePostedAt('5m', seen), seen - 5 * 60_000);
  assert.equal(parsePostedAt('3mo', seen), seen - 3 * 30 * 86_400_000);
  assert.equal(parsePostedAt('2 hrs', seen), seen - 2 * 3_600_000);
  assert.equal(parsePostedAt('Dec 3', seen), Date.UTC(2026, 11, 3));
  assert.equal(parsePostedAt('Sept 30', seen), Date.UTC(2026, 8, 30));
});
