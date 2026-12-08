import type { ParsedPost, Snapshot, SnapshotNode } from './types';
import type { PlatformHints } from './platforms';

/**
 * Turns one raw snapshot into the feed posts it shows. Everything that is not
 * recognised as a post (navigation, DMs that slipped past the screen block,
 * comments, profile pages) is dropped here and never stored.
 *
 * Pure function: no React Native imports, so it runs under `node --test`.
 */
export function parseSnapshot(
  snapshot: Snapshot,
  hints: PlatformHints,
  blockedScreen: RegExp,
): ParsedPost[] {
  if (blockedScreen.test(snapshot.screen)) return [];
  const nodes = [...snapshot.nodes].sort((a, b) => a.b[1] - b.b[1] || a.b[0] - b.b[0]);

  const rowPosts = hints.rowHandle ? parseRowDescriptions(nodes, snapshot, hints) : [];
  const blockPosts = parseAnchoredBlocks(nodes, snapshot, hints);

  // Prefer the anchored parse (separate text views are cleaner); add row
  // descriptions only for handles it did not find.
  const seen = new Set(blockPosts.map((post) => post.authorHandle.toLowerCase()));
  return [...blockPosts, ...rowPosts.filter((post) => !seen.has(post.authorHandle.toLowerCase()))];
}

function label(node: SnapshotNode): string {
  return (node.t ?? node.d ?? '').trim();
}

function cleanHandle(raw: string, hints: PlatformHints): string | null {
  const handle = raw.trim().replace(/^@/, '').replace(/\s*(verified|•|·).*$/i, '');
  return hints.handle.test(handle) ? handle : null;
}

function isAnchor(node: SnapshotNode, hints: PlatformHints): boolean {
  if (node.id && hints.authorIds.test(node.id)) return true;
  // X shows the handle as its own text view: "@handle".
  return hints.platform === 'x' && /^@[A-Za-z0-9_]{1,15}$/.test(label(node));
}

function parseAnchoredBlocks(
  nodes: SnapshotNode[],
  snapshot: Snapshot,
  hints: PlatformHints,
): ParsedPost[] {
  // One anchor per post: an id-tagged handle and a "@handle" text view on the
  // same row describe the same author.
  const anchors = nodes
    .filter((node) => isAnchor(node, hints))
    .filter((node, index, all) => index === 0 || node.b[1] - all[index - 1].b[1] > ANCHOR_SLACK_PX);
  const posts: ParsedPost[] = [];

  anchors.forEach((anchor, index) => {
    const handle = cleanHandle(label(anchor), hints);
    if (!handle) return;
    const top = anchor.b[1] - ANCHOR_SLACK_PX;
    const bottom = anchors[index + 1]?.b[1] ?? Number.POSITIVE_INFINITY;
    const block = nodes.filter((node) => node !== anchor && node.b[1] >= top && node.b[1] < bottom);

    const labels = block.map(label).filter(Boolean);
    const isSponsored = labels.some((value) => hints.sponsored.test(value));
    const text = pickText(block, handle, hints);
    const name = block.find((node) => node.id && /name/i.test(node.id) && label(node) !== label(anchor));

    posts.push({
      platform: hints.platform,
      authorHandle: handle,
      authorName: name ? label(name) : undefined,
      text,
      isSponsored,
      seenAt: snapshot.at,
    });
  });
  return dedupeByHandle(posts);
}

function pickText(block: SnapshotNode[], handle: string, hints: PlatformHints): string | undefined {
  const byId = block.find((node) => node.id && hints.textIds.test(node.id) && label(node));
  const candidates = byId
    ? [label(byId)]
    : block
        .map(label)
        .filter(
          (value) =>
            value.length >= MIN_TEXT_LENGTH &&
            !hints.chrome.test(value) &&
            !hints.sponsored.test(value) &&
            !hints.rowHandle?.(value), // a whole-row description is not a caption
        )
        .sort((a, b) => b.length - a.length);
  const text = candidates[0];
  if (!text) return undefined;
  // Instagram captions start with the author's username; X truncates with "… Show more".
  const stripped = (text.startsWith(`${handle} `) ? text.slice(handle.length + 1) : text).replace(/\s*…\s*show more$/i, '');
  return stripped.trim() || undefined;
}

function parseRowDescriptions(
  nodes: SnapshotNode[],
  snapshot: Snapshot,
  hints: PlatformHints,
): ParsedPost[] {
  const posts: ParsedPost[] = [];
  for (const node of nodes) {
    const value = node.d?.trim();
    if (!value) continue;
    const handle = hints.rowHandle?.(value);
    if (!handle || !hints.handle.test(handle)) continue;
    const afterHandle = value.slice(value.indexOf(`@${handle}`) + handle.length + 1);
    const body = afterHandle
      .replace(/^\s*(verified( account)?)?\s*[·•]?\s*\d+\s*[smhdw]\b\s*/i, '') // "· 2h"
      .replace(/\s*\d[\d,.]*\s*[KMB]?\s+(repl(y|ies)|reposts?|likes?|views?|bookmarks?)\b.*$/i, '')
      .trim();
    posts.push({
      platform: hints.platform,
      authorHandle: handle,
      authorName: value.slice(0, value.indexOf(`@${handle}`)).trim() || undefined,
      text: body || undefined,
      isSponsored: /\b(promoted|ad)\s*$/i.test(value) || /^(ad|promoted)\b/i.test(value),
      seenAt: snapshot.at,
    });
  }
  return dedupeByHandle(posts);
}

function dedupeByHandle(posts: ParsedPost[]): ParsedPost[] {
  const byKey = new Map<string, ParsedPost>();
  for (const post of posts) {
    const key = `${post.authorHandle.toLowerCase()}|${(post.text ?? '').slice(0, 60)}`;
    if (!byKey.has(key)) byKey.set(key, post);
  }
  return [...byKey.values()];
}

const ANCHOR_SLACK_PX = 8;
const MIN_TEXT_LENGTH = 12;
