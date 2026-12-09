/// <reference types="node" />
// Truth Social. SYNTHETIC: built from the layout Truth Social shows, not from
// a captured screen. Replace with real fixtures once captures exist.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseTruthSocial } from '../src/core/truthsocial.ts';
import type { Snapshot, SnapshotNode } from '../src/core/types.ts';

const HOUR = 3_600_000;
const SEEN = Date.UTC(2026, 11, 9, 12);
let y = 200;
const row = (fields: Omit<SnapshotNode, 'b'>): SnapshotNode => ({ ...fields, b: [40, (y += 40), 1040, y + 36] });
const snapshot = (nodes: SnapshotNode[]): Snapshot => ({
  v: 1,
  app: 'com.truthsocial.android.app',
  at: SEEN,
  screen: 'MainActivity',
  nodes,
});

test('truth social: a truth with context, a quote, and a sponsored truth', () => {
  y = 200;
  const posts = parseTruthSocial(
    snapshot([
      row({ t: 'Sam Lee ReTruthed' }),
      row({ t: 'Jane Doe' }),
      row({ d: 'Verified' }),
      row({ t: '@janedoe' }),
      row({ t: '· 2h' }),
      row({ t: 'Big turnout at the town hall tonight.' }),
      row({ t: 'Town Paper' }),
      row({ t: '@townpaper' }),
      row({ t: '5h' }),
      row({ t: 'Town hall meeting moved to 7pm.' }),
      row({ d: 'Reply, 12' }),
      row({ d: 'ReTruth, 34' }),
      row({ d: 'Like, 1.2K' }),
      row({ d: 'Share' }),
      row({ t: 'Acme Cloud' }),
      row({ t: '@acmecloud' }),
      row({ t: 'Sponsored' }),
      row({ t: 'Cut your hosting bill in half.' }),
      row({ d: 'Image' }),
      row({ d: 'Reply' }),
      row({ d: 'Like, 3' }),
    ]),
  );
  assert.equal(posts.length, 2);
  const [jane, ad] = posts;
  assert.equal(jane.authorHandle, 'janedoe');
  assert.equal(jane.authorName, 'Jane Doe');
  assert.equal(jane.verified, true);
  assert.equal(jane.text, 'Big turnout at the town hall tonight.');
  assert.equal(jane.postedAt, SEEN - 2 * HOUR);
  assert.deepEqual(jane.metrics, { comments: 12, reposts: 34, likes: 1200 });
  // The context line names someone the donor may follow: never kept.
  assert.equal(JSON.stringify(jane).includes('Sam Lee'), false);

  assert.equal(ad.authorHandle, 'acmecloud');
  assert.equal(ad.isSponsored, true);
  assert.equal(ad.kind, 'photo');
  assert.equal(ad.text, 'Cut your hosting bill in half.');
});

test('truth social: a handle with no age (a profile link) is not a post', () => {
  y = 200;
  assert.deepEqual(parseTruthSocial(snapshot([row({ t: 'Jane Doe' }), row({ t: '@janedoe' }), row({ t: 'Follow' })])), []);
});
