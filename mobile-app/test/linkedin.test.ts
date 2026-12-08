/// <reference types="node" />
// LinkedIn. SYNTHETIC: built from the labels LinkedIn gives screen readers,
// not from a captured screen. Replace with real fixtures once captures exist.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseLinkedIn } from '../src/core/linkedin.ts';
import type { Snapshot, SnapshotNode } from '../src/core/types.ts';

const HOUR = 3_600_000;
const SEEN = Date.UTC(2026, 11, 8, 12);
let y = 200;
const row = (fields: Omit<SnapshotNode, 'b'>): SnapshotNode => ({ ...fields, b: [40, (y += 40), 1040, y + 36] });
const snapshot = (nodes: SnapshotNode[]): Snapshot => ({ v: 1, app: 'com.linkedin.android', at: SEEN, screen: 'MainActivity', nodes });

test('linkedin: a post with context, and a promoted post', () => {
  y = 200;
  const posts = parseLinkedIn(
    snapshot([
      row({ t: 'Sam Lee likes this' }),
      row({ t: 'Jane Doe' }),
      row({ t: '• 2nd' }),
      row({ t: 'Product Manager at Acme' }),
      row({ t: '5h • Edited •' }),
      row({ t: 'We shipped the new onboarding flow today. Proud of this team…more' }),
      row({ d: 'Image' }),
      row({ t: 'Sam Lee and 120 others' }),
      row({ t: '12 comments' }),
      row({ t: '3 reposts' }),
      row({ d: 'Like' }),
      row({ d: 'Comment' }),
      row({ d: 'Repost' }),
      row({ d: 'Send' }),
      row({ t: 'Acme Cloud' }),
      row({ t: '48,210 followers' }),
      row({ t: 'Promoted' }),
      row({ t: 'Cut your hosting bill in half. Start a free trial today.' }),
      row({ d: 'Like' }),
    ]),
  );
  assert.equal(posts.length, 2);
  const [jane, ad] = posts;
  assert.equal(jane.authorHandle, 'Jane Doe');
  assert.equal(jane.text, 'We shipped the new onboarding flow today. Proud of this team');
  assert.equal(jane.kind, 'photo');
  assert.equal(jane.postedAt, SEEN - 5 * HOUR);
  assert.deepEqual(jane.metrics, { likes: 121, comments: 12, reposts: 3 });
  assert.equal(jane.isSponsored, false);
  // The context line names a connection: never kept anywhere on the post.
  assert.equal(JSON.stringify(jane).includes('Sam Lee'), false);
  assert.equal(JSON.stringify(jane).includes('2nd'), false);

  assert.equal(ad.authorHandle, 'Acme Cloud');
  assert.equal(ad.isSponsored, true);
});

test('linkedin: the previous post\'s counts are not the next author (seen on a phone)', () => {
  y = 200;
  const posts = parseLinkedIn(
    snapshot([
      row({ t: '579 reactions' }),
      row({ t: 'Climate Org' }),
      row({ t: 'Promoted' }),
      row({ t: 'You can use our resources to help promote understanding.' }),
    ]),
  );
  assert.equal(posts[0].authorHandle, 'Climate Org');
  assert.equal(posts[0].isSponsored, true);
});
