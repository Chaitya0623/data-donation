/// <reference types="node" />
// X on iOS. SYNTHETIC: rows of recognised text laid out as X shows them, not
// a captured screen. Replace with real fixtures once an iPhone has been tested.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseXOcr } from '../src/core/x-ocr.ts';
import type { Snapshot, SnapshotNode } from '../src/core/types.ts';

const HOUR = 3_600_000;
const SEEN = Date.UTC(2026, 11, 12, 12);
const W = 1170;
let y = 300;
const line = (t: string, x = 150): SnapshotNode => ({ t, b: [x, (y += 60), x + 700, y + 44] });
/** Several texts on one row, at x positions. */
const row = (...cells: [string, number][]): SnapshotNode[] => {
  y += 60;
  return cells.map(([t, x]) => ({ t, b: [x, y, x + 120, y + 44] }));
};
const snapshot = (nodes: SnapshotNode[]): Snapshot => ({ v: 1, app: 'ocr:x', at: SEEN, screen: 'broadcast', size: [W, 2532], nodes });

test('x ocr: a post with a quote, counts by position, and an ad', () => {
  y = 300;
  const posts = parseXOcr(
    snapshot([
      line('Jane Doe @janedoe · 2h'),
      line('Big turnout at the town hall'),
      line('tonight. Thanks all who came.'),
      line('Show more'),
      line('Town Paper @townpaper · 5h', 180),
      line('Meeting moved to 7pm.', 180),
      ...row(['12', 230], ['34', 480], ['1.2K', 720], ['56K', 960]),
      line('Acme Cloud @acmecloud Ad'),
      line('Cut your hosting bill in half.'),
      ...row(['3', 230], ['9', 720]),
    ]),
  );
  assert.equal(posts.length, 2);
  const [jane, ad] = posts;
  assert.equal(jane.authorHandle, 'janedoe');
  assert.equal(jane.authorName, 'Jane Doe');
  assert.equal(jane.text, 'Big turnout at the town hall\ntonight. Thanks all who came.');
  assert.equal(jane.postedAt, SEEN - 2 * HOUR);
  assert.deepEqual(jane.metrics, { comments: 12, reposts: 34, likes: 1200, views: 56000 });
  assert.equal(jane.isSponsored, false);

  assert.equal(ad.authorHandle, 'acmecloud');
  assert.equal(ad.isSponsored, true);
  assert.deepEqual(ad.metrics, { comments: 3, likes: 9 });
});

test('x ocr: an @mention in text is not a post', () => {
  y = 300;
  const posts = parseXOcr(snapshot([line('Jane Doe @janedoe · 2h'), line('thanks @acme for the help')]));
  assert.equal(posts.length, 1);
  assert.equal(posts[0].text, 'thanks @acme for the help');
});
