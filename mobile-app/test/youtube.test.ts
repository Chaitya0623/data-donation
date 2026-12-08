/// <reference types="node" />
// Fixtures follow the formats YouTube 21.47 exposed on 2026-11-30 (captured
// on a test account). They keep only public video titles and channel names.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Snapshot, SnapshotNode } from '../src/core/types.ts';
import { parseVideoCard, parseYouTube } from '../src/core/youtube.ts';

function node(top: number, fields: Omit<SnapshotNode, 'b'>): SnapshotNode {
  return { ...fields, b: [0, top, 1080, top + 60] };
}

function snapshot(nodes: SnapshotNode[]): Snapshot {
  return { v: 1, app: 'com.google.android.youtube', at: Date.UTC(2026, 10, 30), screen: 'android.widget.FrameLayout', nodes };
}

test('video card description → channel and title', () => {
  assert.deepEqual(
    parseVideoCard(
      "Ukraine's drone war spreads to Africa's Sahel | Reuters World News - 10 minutes, 28 seconds -  - Reuters, Verified - 73 thousand views - 1 day ago - play video",
    ),
    { authorHandle: 'Reuters', authorName: 'Reuters', text: "Ukraine's drone war spreads to Africa's Sahel | Reuters World News" },
  );
});

test('home feed card: "Go to channel NAME - NAME" format', () => {
  assert.deepEqual(
    parseVideoCard(
      'Strong earthquakes hit Alaska, California, Mexico: Seismologist reacts - 11 minutes, 3 seconds - Go to channel CNN - CNN, Verified - 196 thousand views - 2 hours ago - play video',
    ),
    { authorHandle: 'CNN', authorName: 'CNN', text: 'Strong earthquakes hit Alaska, California, Mexico: Seismologist reacts' },
  );
});

test('home feed card: channel names containing " - "', () => {
  assert.deepEqual(
    parseVideoCard(
      'December Will Be WORSE Than We Expected... - 16 minutes, 23 seconds - Go to channel Max Velocity - Severe Weather Center - Max Velocity - Severe Weather Center, Verified - 922 thousand views - 6 hours ago - play video',
    ),
    {
      authorHandle: 'Max Velocity - Severe Weather Center',
      authorName: 'Max Velocity - Severe Weather Center',
      text: 'December Will Be WORSE Than We Expected...',
    },
  );
});

test('home feed card: collaboration ("NAME and 2 more")', () => {
  assert.deepEqual(
    parseVideoCard(
      'This Is What MAGNESIUM Does to Your KIDNEYS If You Take It EVERY DAY - 13 minutes, 1 second - Go to channel Food Facts - Food Facts and 2 more - 1.2 million views - 2 weeks ago - play video',
    ),
    { authorHandle: 'Food Facts', authorName: 'Food Facts', text: 'This Is What MAGNESIUM Does to Your KIDNEYS If You Take It EVERY DAY' },
  );
});

test('home feed card: live stream ("N watching", no duration)', () => {
  assert.deepEqual(
    parseVideoCard(
      'LIVE: Ossoff ERUPTS At Hegseth! Iran War Questions Leave Pentagon Chief Under Pressure | N18G -  - Go to channel CNN-News18 - CNN-News18, Verified - 491 watching - Live - play video',
    ),
    {
      authorHandle: 'CNN-News18',
      authorName: 'CNN-News18',
      text: 'LIVE: Ossoff ERUPTS At Hegseth! Iran War Questions Leave Pentagon Chief Under Pressure | N18G',
    },
  );
});

test('titles that contain " - " keep it', () => {
  assert.equal(
    parseVideoCard('NBC Nightly News Full Episode - Nov. 29 - 17 minutes, 16 seconds -  - NBC News, Verified - 628 thousand views - 14 hours ago - play video')?.text,
    'NBC Nightly News Full Episode - Nov. 29',
  );
});

test('truncated descriptions still parse when the views segment is present', () => {
  assert.equal(
    parseVideoCard('Journalist discusses war - 9 minutes, 43 seconds -  - CNN, Verified - 53 thousand views - 21 hours ago')?.authorHandle,
    'CNN',
  );
});

test('labels that are not cards are ignored', () => {
  for (const label of ['Go to channel', 'Reuters, 73 thousand views, 1 day ago', '17 minutes, 16 seconds', 'Navigate up', undefined]) {
    assert.equal(parseVideoCard(label), null);
  }
});

test('shorts: handle from "Go to channel", title just below, not the handle text', () => {
  const posts = parseYouTube(
    snapshot([
      node(1951, { d: 'Go to channel @Foeko' }),
      node(1960, { t: '@Foeko', d: '@Foeko' }),
      node(1951, { d: 'Subscribe to @Foeko.' }),
      node(2057, { d: 'The Most Wholesome Gaming Moment Ever!' }),
      node(1189, { d: 'like this video along with 933 thousand other people' }),
    ]),
  );
  assert.deepEqual(
    posts.map((post) => [post.authorHandle, post.text, post.isSponsored]),
    [['Foeko', 'The Most Wholesome Gaming Moment Ever!', false]],
  );
});

test('feed ad card and pre-roll ad are marked sponsored', () => {
  const posts = parseYouTube(
    snapshot([
      node(1739, { d: 'TikTok Lite - Faster TikTok\nAd\n4.3 stars\nFREE' }),
      node(1822, { t: 'Sponsored', d: 'Sponsored' }),
      node(1897, { t: 'Watch more, spend less data', d: 'Watch more, spend less data' }),
      node(1599, { id: 'ad_progress_text', t: 'Sponsored', d: 'Sponsored My Ad Center' }),
      node(1660, { d: '0 minutes 25 seconds of 0 minutes 33 seconds' }),
      node(1740, { t: 'TikTok: Videos, Music & LIVE', d: 'TikTok: Videos, Music & LIVE' }),
    ]),
  );
  assert.deepEqual(
    posts.map((post) => [post.authorHandle, post.text, post.isSponsored]),
    [
      ['TikTok Lite - Faster TikTok', 'Watch more, spend less data', true],
      ['TikTok: Videos, Music & LIVE', undefined, true],
    ],
  );
});

test('the watch page of a video the donor opened yields nothing', () => {
  const posts = parseYouTube(
    snapshot([
      node(63, { id: 'watch_player', d: 'Video player' }),
      node(1917, { t: 'Journalist discusses war, Trump, China, Putin', d: 'Journalist discusses war, Trump, China, Putin' }),
      node(1996, { t: '@CNN', d: '@CNN' }),
      node(1996, { t: '53 thousand views. 21 hours ago.', d: '53 thousand views. 21 hours ago.' }),
      node(2060, { d: 'CNN 20.1M subscribers' }),
    ]),
  );
  assert.deepEqual(posts, []);
});

test('home feed card: collaboration of two named channels', () => {
  assert.deepEqual(
    parseVideoCard(
      'This Will Cost Putin CRIMEA… And Right After the Entire WAR - 18 minutes, 20 seconds - Go to channel Battlefield Debrief 2 - Battlefield Debrief 2 and States Debrief - 293 thousand views - 3 days ago - play video',
    ),
    {
      authorHandle: 'Battlefield Debrief 2',
      authorName: 'Battlefield Debrief 2',
      text: 'This Will Cost Putin CRIMEA… And Right After the Entire WAR',
      collaborators: ['States Debrief'],
    },
  );
});

// Captured on a real phone (OnePlus, YouTube 21.47.483) on 2026-12-08: en
// dashes between some segments, and a lowercase "verified".
test('21.47 on a phone: en-dash cards with a lowercase verified badge', () => {
  const [card, ...rest] = parseYouTube(
    snapshot([
      node(800, {
        d: 'BRILLIANT QUEEN SACRIFICE AT WORLD CHESS CHAMPIONSHIP! – 21 minutes, 55 seconds – Go to channel GothamChess – GothamChess, verified - 862 thousand views - 5 hours ago – play video',
      }),
      node(900, { d: 'Go to channel GothamChess' }),
      node(920, { d: '@GothamChess' }),
      node(1200, {
        d: 'The Difference Between Ascendant and Immortal Players – 13 minutes, 32 seconds – Go to channel bonkar – bonkar - 9.3 thousand views - 5 hours ago – play video',
      }),
    ]),
  );
  assert.equal(card.authorHandle, 'GothamChess');
  assert.equal(card.text, 'BRILLIANT QUEEN SACRIFICE AT WORLD CHESS CHAMPIONSHIP!');
  assert.equal(card.verified, true);
  assert.equal(card.durationSec, 21 * 60 + 55);
  assert.deepEqual(card.metrics, { views: 862_000 });
  assert.equal(card.postedLabel, '5 hours ago');
  assert.equal(rest.length, 1);
  assert.equal(rest[0].authorHandle, 'bonkar');
  assert.equal(rest[0].verified, undefined);
});

test('21.47 on a phone: "Sponsored –" feed ad with the advertiser below', () => {
  const posts = parseYouTube(
    snapshot([
      node(300, {
        d: "Sponsored – Find what's for you on TikTok.\nJoin your friends and discover videos you love, only on TikTok\nTikTok – Visit site - Link opens in new window",
      }),
      node(700, { t: 'TikTok', d: 'TikTok' }),
      node(740, { t: 'Sponsored', d: 'Sponsored' }),
      node(780, { d: 'More options' }),
    ]),
  );
  assert.equal(posts.length, 1);
  assert.equal(posts[0].authorHandle, 'TikTok');
  assert.equal(posts[0].text, "Find what's for you on TikTok.");
  assert.equal(posts[0].isSponsored, true);
});
