/// <reference types="node" />
// Fixtures follow the formats Instagram exposed on 2026-12-01 (captured on a
// test account). They keep only public posts from brand and creator accounts.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseCaption, parseInstagram } from '../src/core/instagram.ts';
import { mergeSightings } from '../src/core/sightings.ts';
import type { Snapshot, SnapshotNode } from '../src/core/types.ts';

function node(top: number, fields: Omit<SnapshotNode, 'b'>): SnapshotNode {
  return { ...fields, b: [0, top, 1080, top + 60] };
}

function snapshot(nodes: SnapshotNode[], at = Date.UTC(2026, 11, 1, 12)): Snapshot {
  return { v: 1, app: 'com.instagram.android', at, screen: 'com.instagram.mainactivity.InstagramMainActivity', nodes };
}

const header = (top: number, label: string) => node(top, { id: 'row_feed_profile_header', d: label });
const caption = (top: number, handle: string, text: string) => [
  node(top, { t: `${handle} ${text}` }),
  node(top, { d: handle }),
  node(top, { d: text.replace(/… more$/, '') }),
];

test('header and caption on one screen make one post with a display name', () => {
  const posts = parseInstagram(
    snapshot([
      node(1802, { id: 'row_feed_photo_imageview', d: 'Suggested Reel by WhatsApp, 2,450 likes, 126 comments, 9 hours ago' }),
      header(1802, 'whatsapp posted a video 9 hours ago'),
      node(1802, { id: 'row_feed_photo_profile_name', t: 'whatsapp', d: 'whatsapp' }),
      node(1868, { id: 'secondary_label', t: 'Original audio', d: 'Original audio' }),
      ...caption(2050, 'whatsapp', 'Voice Chat your group chat for all urgent matters ☎️'),
    ]),
  );
  assert.deepEqual(
    posts.map((post) => [post.authorHandle, post.authorName, post.text, post.isSponsored]),
    [['whatsapp', 'WhatsApp', 'Voice Chat your group chat for all urgent matters ☎️', false]],
  );
});

test('a caption alone, with "… more" and invisible separators', () => {
  assert.deepEqual(parseCaption(node(0, { t: 'instagram DIY fish squishy 🐟⁣… more' }), node(0, { d: 'instagram' })), {
    handle: 'instagram',
    text: 'DIY fish squishy 🐟…',
  });
});

test('places in the header and "Sponsored" under it', () => {
  const posts = parseInstagram(
    snapshot([
      header(400, 'oakleymeta posted a photo in Whistler Village 1 day ago'),
      node(466, { id: 'secondary_label', t: 'Sponsored', d: 'Sponsored' }),
      header(1800, 'metanewsroom posted a carousel 3 hours ago'),
    ]),
  );
  assert.deepEqual(
    posts.map((post) => [post.authorHandle, post.isSponsored]),
    [
      ['oakleymeta', true],
      ['metanewsroom', false],
    ],
  );
});

test("a neighbouring post's media label is not taken as the display name", () => {
  const posts = parseInstagram(
    snapshot([
      node(0, { id: 'row_feed_photo_imageview', d: 'Suggested Reel by Instagram, 1,051,222 likes, 15.1K comments, November 6' }),
      node(0, { t: '1 day ago', d: '1 day ago' }),
      header(0, 'oakleymeta posted a photo 1 day ago'),
    ]),
  );
  assert.equal(posts[0].authorName, undefined);
});

test('story tray, suggested accounts and a caption of a different author are not mixed up', () => {
  const posts = parseInstagram(
    snapshot([
      node(210, { d: "someone's story, 0 of 1, Unseen." }),
      node(493, { id: 'username', t: 'Your story' }),
      node(582, { t: 'Suggested for you', d: 'Suggested for you' }),
      node(1095, { t: 'flame', d: 'flame' }),
      node(1261, { id: 'inline_follow_button', t: 'Follow', d: 'Follow flame' }),
      header(1450, 'instagram posted a video 1 day ago'),
      ...caption(1975, 'facebook', 'Love it when they comment “we need to… more'),
    ]),
  );
  assert.deepEqual(
    posts.map((post) => [post.authorHandle, post.text]),
    [
      ['instagram', undefined],
      ['facebook', 'Love it when they comment “we need to…'],
    ],
  );
});

test('a header read on one screen and its caption on the next merge into one sighting', () => {
  const t0 = Date.UTC(2026, 11, 1, 12);
  let sightings = mergeSightings([], parseInstagram(snapshot([header(1900, 'garyhershorn posted a carousel November 24')], t0)));
  sightings = mergeSightings(
    sightings,
    parseInstagram(snapshot(caption(900, 'garyhershorn', 'The full Beaver Supermoon rises behin… more'), t0 + 3_000)),
  );
  assert.equal(sightings.length, 1);
  assert.equal(sightings[0].text, 'The full Beaver Supermoon rises behin…');
  assert.equal(sightings[0].timesSeen, 2);

  // A second, different caption from the same account is a second post.
  sightings = mergeSightings(sightings, parseInstagram(snapshot(caption(900, 'garyhershorn', 'Another night, another moon'), t0 + 9_000)));
  assert.equal(sightings.length, 2);
});

test('reels tab: author by id, caption just below, next reel sliding in', () => {
  const posts = parseInstagram(
    snapshot([
      node(63, { id: 'clips_media_component', d: 'Reel by wasted. Double tap to play or pause.' }),
      node(427, { id: 'clips_author_username', t: 'instagram', d: 'instagram' }),
      node(1993, { id: 'clips_author_username', t: 'wasted', d: 'wasted' }),
      node(1981, { id: 'inline_follow_button', t: 'Follow', d: 'Follow WASTED' }),
      node(2085, { d: '🤣 …' }),
      node(1253, { id: 'like_count', t: 'Like number is 517333. View likes' }),
    ]),
  );
  assert.deepEqual(
    posts.map((post) => [post.authorHandle, post.text]),
    [
      ['instagram', undefined],
      ['wasted', '🤣…'],
    ],
  );
});

test('reels: the sound line is not the caption; the Follow button gives the name', () => {
  const posts = parseInstagram(
    snapshot([
      node(1960, { id: 'clips_author_username', t: 'badbatchbaking', d: 'badbatchbaking' }),
      node(2016, { d: "Dean Martin · Ain't That A Kick In The Head (feat. Nelson Riddle)" }),
      node(1971, { id: 'inline_follow_button', t: 'Follow', d: 'Follow Mallory Austin | Food Blogger' }),
      node(2075, { d: 'Cookie Fries! The cutest, most dippable treat. …' }),
    ]),
  );
  assert.deepEqual(
    posts.map((post) => [post.authorHandle, post.authorName, post.text]),
    [['badbatchbaking', 'Mallory Austin | Food Blogger', 'Cookie Fries! The cutest, most dippable treat.…']],
  );
});

test('a comments sheet over the feed yields nothing', () => {
  const posts = parseInstagram(
    snapshot([
      node(0, { id: 'background_dimmer' }),
      header(300, 'metanewsroom posted a carousel 3 hours ago'),
      node(783, { id: 'title_text_view', t: 'Comments' }),
      node(1043, { t: 'someone said fair play', d: 'someone said fair play' }),
    ]),
  );
  assert.deepEqual(posts, []);
});
