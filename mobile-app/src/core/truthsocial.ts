import { compactMetrics, parsePostedAt, SHORT_AGO } from './metadata.ts';
import { countOf, inReadingOrder, label, labels } from './nodes.ts';
import type { ParsedPost, PostKind, Snapshot, SnapshotNode } from './types';

/**
 * Truth Social (com.truthsocial.android.app) parser. FIRST DRAFT: written
 * from the layout Truth Social shows (it is close to X and Mastodon), not yet
 * checked against real snapshots. Tune it with captures before trusting the
 * numbers, and add each real layout as a fixture in test/truthsocial.test.ts.
 *
 * A "truth" reads, top to bottom:
 *   sometimes a context line ("Jane Doe ReTruthed")
 *   the display name, sometimes a "Verified" badge
 *   "@handle", then the post age ("2h", "· 2h") or "Sponsored"/"Ad"
 *   the text
 *   photo or video ("Image", "Video")
 *   buttons, whose labels may carry counts: "Reply, 12", "ReTruth 34",
 *     "Like, 1.2K", "Share"
 *
 * Never kept: the context line (it can name an account the donor follows).
 * A quoted truth has its own @handle but no buttons; its text is skipped and
 * it is not taken for a post of its own.
 */
export function parseTruthSocial(snapshot: Snapshot): ParsedPost[] {
  const nodes = inReadingOrder(snapshot.nodes);
  const anchors = nodes
    .map((node, index) => ({ index, handle: handleOf(label(node)) }))
    .filter((entry): entry is { index: number; handle: string } => !!entry.handle && hasHeaderAfter(nodes, entry.index));

  // A handle with no buttons between it and the previous handle is a quoted truth inside that post.
  const isAction = (node: SnapshotNode) => ACTION.test(buttonName(label(node)));
  const mains = anchors.filter(
    ({ index }, position) => position === 0 || nodes.slice(anchors[position - 1].index + 1, index).some(isAction),
  );

  const posts: ParsedPost[] = [];
  mains.forEach(({ index, handle }, position) => {
    const next = mains[position + 1]?.index ?? nodes.length;
    const lastAction = lastIndexOf(nodes, index, next, isAction);
    const end = lastAction >= 0 ? lastAction + 1 : next;
    const block = nodes.slice(index + 1, end);
    const header = nodes.slice(Math.max(0, index - 3), index + 3).flatMap(labels);
    const all = block.flatMap(labels);
    const age = nodes.slice(index + 1, index + 4).map((node) => ageOf(label(node))).find(Boolean);
    posts.push({
      platform: 'truthsocial',
      authorHandle: handle,
      authorName: nameBefore(nodes, index),
      text: textOf(block),
      isSponsored: header.some((value) => SPONSORED.test(value)),
      seenAt: snapshot.at,
      kind: kindOf(all),
      postedLabel: age,
      postedAt: age ? parsePostedAt(age, snapshot.at) : undefined,
      verified: header.some((value) => /^verified( account)?$/i.test(value)) || undefined,
      metrics: compactMetrics({
        comments: countOf(all, /replies|reply|comments?/) ?? buttonCount(all, /^repl(y|ies)\b/i),
        reposts: countOf(all, /retruths?|reposts?/) ?? buttonCount(all, /^(retruth|repost)\b/i),
        likes: countOf(all, /likes?/) ?? buttonCount(all, /^likes?\b/i),
      }),
    });
  });
  return posts;
}

function handleOf(value: string): string | undefined {
  return /^@([A-Za-z0-9_]{1,30})$/.exec(value)?.[1];
}

/** A post's handle is followed within three nodes by its age or "Sponsored". */
function hasHeaderAfter(nodes: SnapshotNode[], index: number): boolean {
  return nodes.slice(index + 1, index + 4).some((node) => {
    const value = label(node);
    return !!ageOf(value) || SPONSORED.test(value);
  });
}

/** The display name: the nearest label above the handle that is not a badge or context. */
function nameBefore(nodes: SnapshotNode[], index: number): string | undefined {
  for (let at = index - 1; at >= Math.max(0, index - 3); at -= 1) {
    const value = label(nodes[at]);
    if (!value || /^verified( account)?$/i.test(value)) continue;
    if (CONTEXT.test(value) || ACTION.test(buttonName(value)) || value.length > 60) return undefined;
    return value;
  }
  return undefined;
}

/** The post text: the labels between the header and the media or buttons, stopping at a quote. */
function textOf(block: SnapshotNode[]): string | undefined {
  const lines: string[] = [];
  for (const node of block) {
    const value = label(node);
    if (!value || ageOf(value) || SPONSORED.test(value) || CHROME.test(value)) continue;
    if (handleOf(value)) {
      lines.pop(); // the quoted truth's display name, just above its handle
      break;
    }
    if (MEDIA.test(value) || ACTION.test(buttonName(value))) break;
    lines.push(value);
  }
  const text = lines.join('\n').trim();
  return text || undefined;
}

function lastIndexOf(nodes: SnapshotNode[], from: number, to: number, test: (node: SnapshotNode) => boolean): number {
  for (let at = to - 1; at > from; at -= 1) if (test(nodes[at])) return at;
  return -1;
}

/** "· 2h", "2h", "2 hours ago" → the age as shown, without the dot. */
function ageOf(value: string): string | undefined {
  const clean = value.replace(/^[•·]\s*/, '').trim();
  if (SHORT_AGO.test(clean.toLowerCase())) return clean;
  if (/^\d+\s+(second|minute|hour|day|week|month|year)s?\s+ago$/i.test(clean)) return clean;
  return undefined;
}

/** "Reply, 12" → "Reply". */
function buttonName(value: string): string {
  return value.split(/[,:]|\s+\d/)[0].trim();
}

/** "Reply, 12" or "ReTruth 34": the count on the button itself. */
function buttonCount(values: string[], button: RegExp): number | undefined {
  for (const value of values) {
    if (!button.test(value)) continue;
    const match = /[\s,:]([\d.,]+\s?[KMB]?)$/i.exec(value);
    if (match) return countOf([`${match[1].replace(/\s/g, '')} n`], /n/);
  }
  return undefined;
}

function kindOf(values: string[]): PostKind | undefined {
  if (values.some((value) => /^(video|play video|video player)\b/i.test(value))) return 'video';
  if (values.some((value) => /^(image|photo)\b/i.test(value))) return 'photo';
  return undefined;
}

const SPONSORED = /^(sponsored|ad|promoted)$/i;
const ACTION = /^(reply|replies|retruth|repost|quote|like|likes|share|more|more options)$/i;
const MEDIA = /^(image|photo|video|play video|video player)\b/i;
const CONTEXT = /(retruthed|reposted|liked|pinned)$/i;
const CHROME = /^(follow|following|translate|show more|see more|read more|edited)$/i;
