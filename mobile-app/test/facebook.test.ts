/// <reference types="node" />
// Facebook (com.facebook.katana). SYNTHETIC: built from the labels Facebook
// gives screen readers, not from a captured screen. Replace with real
// fixtures once captures exist.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseFacebook } from '../src/core/facebook.ts';
import type { Snapshot, SnapshotNode } from '../src/core/types.ts';

const HOUR = 3_600_000;
const SEEN = Date.UTC(2026, 11, 8, 12);
let y = 200;
const row = (fields: Omit<SnapshotNode, 'b'>): SnapshotNode => ({ ...fields, b: [40, (y += 40), 1040, y + 36] });
const snapshot = (nodes: SnapshotNode[]): Snapshot => ({ v: 1, app: 'com.facebook.katana', at: SEEN, screen: 'FbMainTabActivity', nodes });

test('facebook: a post, a suggested post and an ad', () => {
  y = 200;
  const posts = parseFacebook(
    snapshot([
      row({ t: 'Jane Doe' }),
      row({ t: '2h ·' }),
      row({ d: 'Shared with Public' }),
      row({ t: 'Finally finished the trail run along the coast this morning… See more' }),
      row({ d: 'Photo' }),
      row({ t: '1.2K reactions' }),
      row({ t: '34 comments' }),
      row({ t: '5 shares' }),
      row({ d: 'Like' }),
      row({ d: 'Comment' }),
      row({ d: 'Share' }),
      row({ t: 'Suggested for you' }),
      row({ t: 'City Parks Department' }),
      row({ d: 'Verified account' }),
      row({ t: 'December 3 at 9:12 AM ·' }),
      row({ t: 'The north lawn reopens on Saturday with new benches.' }),
      row({ d: 'Video' }),
      row({ t: '12K views' }),
      row({ d: 'Like' }),
      row({ t: 'Acme Running Shoes' }),
      row({ t: 'Sponsored ·' }),
      row({ t: 'Run further with our lightest shoe yet. Free shipping.' }),
      row({ d: 'Like' }),
    ]),
  );
  assert.equal(posts.length, 3);
  const [jane, parks, ad] = posts;
  assert.equal(jane.authorHandle, 'Jane Doe');
  assert.equal(jane.text, 'Finally finished the trail run along the coast this morning');
  assert.equal(jane.kind, 'photo');
  assert.equal(jane.postedLabel, '2h');
  assert.equal(jane.postedAt, SEEN - 2 * HOUR);
  assert.deepEqual(jane.metrics, { likes: 1200, comments: 34, shares: 5 });
  assert.equal(jane.isSponsored, false);
  assert.equal(jane.suggested, undefined);

  assert.equal(parks.authorHandle, 'City Parks Department');
  assert.equal(parks.suggested, true);
  assert.equal(parks.verified, true);
  assert.equal(parks.kind, 'video');
  assert.equal(parks.postedLabel, 'December 3');
  assert.deepEqual(parks.metrics, { views: 12000 });

  assert.equal(ad.authorHandle, 'Acme Running Shoes');
  assert.equal(ad.isSponsored, true);
});

test('facebook: "is with" and "shared a memory" keep only the name', () => {
  y = 200;
  const [post] = parseFacebook(
    snapshot([row({ t: 'Sam Lee is with Jane Doe.' }), row({ t: 'Yesterday at 4:05 PM' }), row({ t: 'Great dinner with old friends tonight' })]),
  );
  assert.equal(post.authorHandle, 'Sam Lee');
  assert.equal(post.postedLabel, 'Yesterday');
});

test('facebook: a screen without post ages gives nothing', () => {
  y = 200;
  assert.deepEqual(parseFacebook(snapshot([row({ t: 'Marketplace' }), row({ t: 'Today’s picks' }), row({ t: 'Bike $120' })])), []);
});
