/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { attachLinks, linksIn } from '../src/core/links.ts';
import { mergeSightings } from '../src/core/sightings.ts';
import type { ParsedPost, SnapshotNode } from '../src/core/types.ts';

test('links: written out in text, cut off, or with a scheme', () => {
  assert.deepEqual(linksIn('Read this: nytimes.com/2026/12/10/climate/flood… and more'), ['nytimes.com/2026/12/10/climate/flood']);
  assert.deepEqual(linksIn('Full story https://example.org/a?b=1.'), ['https://example.org/a?b=1']);
  assert.deepEqual(linksIn('see www.simppl.org'), ['www.simppl.org']);
});

test('links: not emails, handles, abbreviations or app links', () => {
  assert.deepEqual(linksIn('mail me at jane@acme.com, e.g. tomorrow; Mr.Smith said'), []);
  assert.deepEqual(linksIn('ping @news.com'), []);
});

test('links: a link span on the node holding the post text', () => {
  const post: ParsedPost = { platform: 'x', authorHandle: 'jane', text: 'New report out today example.org', isSponsored: false, seenAt: 0 };
  const nodes: SnapshotNode[] = [
    { t: 'New report out today example.org', u: ['https://example.org/reports/2026', 'https://example.org/reports/2026'], b: [0, 0, 1, 1] },
    { t: 'Someone else', u: ['https://other.example.com'], b: [0, 0, 1, 1] },
  ];
  attachLinks([post], nodes);
  assert.deepEqual(post.links, ['https://example.org/reports/2026']);
});

test('links: kept across readings of the same post', () => {
  const base: ParsedPost = { platform: 'x', authorHandle: 'jane', text: 'Story at example.org', isSponsored: false, seenAt: 1 };
  const first = mergeSightings([], [{ ...base, links: ['example.org'] }]);
  const second = mergeSightings(first, [{ ...base, seenAt: 2, links: ['https://example.org/story'] }]);
  assert.deepEqual(second[0].links, ['example.org', 'https://example.org/story']);
});
