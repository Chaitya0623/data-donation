import { compactMetrics, parsePostedAt } from './metadata.ts';
import { countOf, inReadingOrder, label, labels } from './nodes.ts';
import type { ParsedPost, PostKind, Snapshot, SnapshotNode } from './types';

/**
 * Facebook (com.facebook.katana) parser. FIRST DRAFT: written from the labels
 * Facebook's Android app gives screen readers, not yet checked against real
 * snapshots. Tune it with captures before trusting the numbers, and add each
 * real layout as a fixture in test/facebook.test.ts.
 *
 * A feed post reads, top to bottom:
 *   author name ("Jane Doe", or "Jane Doe is with Sam Lee")
 *   post age ("2h", "Yesterday at 4:05 PM", "December 3") or "Sponsored"
 *   the audience icon ("Shared with Public")
 *   the post text, often ending "… See more"
 *   photo or video ("Photo", "Video", "May be an image of …")
 *   counts ("1.2K reactions", "34 comments", "5 shares", "12K views")
 *   buttons: Like, Comment, Share
 *
 * Facebook shows names, not usernames, so `authorHandle` holds the name.
 * "Suggested for you" marks a post from a page or person the donor does not
 * follow; like Instagram's, it stays on the phone.
 */
export function parseFacebook(snapshot: Snapshot): ParsedPost[] {
  const nodes = inReadingOrder(snapshot.nodes);
  const headers = nodes
    .map((node, index) => ({ node, index }))
    .filter(({ node }) => POST_AGE.test(label(node)) || SPONSORED.test(label(node)));

  const posts: ParsedPost[] = [];
  let previousEnd = 0;
  headers.forEach(({ index }, position) => {
    if (index < previousEnd) return; // "2h" and "Sponsored" in one header
    const author = authorBefore(nodes, index);
    if (!author) return;
    const end = headers.slice(position + 1).find((next) => next.index > index + 1 && authorBefore(nodes, next.index))?.index;
    const blockEnd = end === undefined ? nodes.length : Math.max(index + 1, end - 1);
    previousEnd = blockEnd;
    const block = nodes.slice(index, blockEnd);
    const all = block.flatMap(labels);
    const header = nodes.slice(Math.max(0, index - 3), index + 2).flatMap(labels);

    const age = block.map(label).find((value) => POST_AGE.test(value));
    const postedLabel = age ? cleanAge(age) : undefined;
    posts.push({
      platform: 'facebook',
      authorHandle: author,
      authorName: author,
      text: pickText(block, author),
      isSponsored: [...header, ...all].some((value) => SPONSORED.test(value)),
      seenAt: snapshot.at,
      kind: kindOf(all),
      postedLabel,
      postedAt: parsePostedAt(postedLabel, snapshot.at),
      suggested: header.some((value) => SUGGESTED.test(value)) || undefined,
      verified: header.some((value) => /^verified( account)?$/i.test(value)) || undefined,
      metrics: compactMetrics({
        likes: countOf(all, /reactions?|likes?/),
        comments: countOf(all, /comments?/),
        shares: countOf(all, /shares?/),
        views: countOf(all, /views?|plays?/),
      }),
    });
  });
  return posts;
}

/** The author's name: the nearest name-like label above the post age. */
function authorBefore(nodes: SnapshotNode[], index: number): string | undefined {
  for (let back = index - 1; back >= Math.max(0, index - 3); back -= 1) {
    const value = label(nodes[back]);
    if (!value || CHROME.test(value) || SUGGESTED.test(value) || POST_AGE.test(value)) continue;
    // "Jane Doe is with Sam Lee", "Jane Doe shared a memory", "Page Name updated their cover photo".
    const name = value.replace(/\s+(?:is|was|shared|updated|added|changed|posted|reacted|commented|likes?)\b.*$/i, '').trim();
    if (name.length >= 2 && name.length <= 80 && !/[.!?]$/.test(name)) return name;
    return undefined;
  }
  return undefined;
}

function pickText(block: SnapshotNode[], author: string): string | undefined {
  const text = block
    .map(label)
    .filter(
      (value) =>
        value.length >= 12 &&
        value !== author &&
        !CHROME.test(value) &&
        !POST_AGE.test(value) &&
        !COUNT_ONLY.test(value) &&
        !MEDIA.test(value),
    )
    .sort((a, b) => b.length - a.length)[0];
  return text?.replace(/\s*(?:…|\.\.\.)\s*see more$/i, '').trim() || undefined;
}

function kindOf(values: string[]): PostKind | undefined {
  if (values.some((value) => /^(reel|reels)\b/i.test(value))) return 'reel';
  if (values.some((value) => /^(video|play video|live video)\b/i.test(value))) return 'video';
  const photos = values.filter((value) => /^(photo|image|may be an image|may be a photo)\b/i.test(value)).length;
  if (photos > 1 || values.some((value) => /^\+\d+$/.test(value))) return 'carousel';
  if (photos === 1) return 'photo';
  return undefined;
}

/** "2h ·", "Yesterday at 4:05 PM", "December 3 at 9:12 AM" → "2h", "Yesterday", "December 3". */
function cleanAge(value: string): string {
  return value
    .replace(/\s*[·•].*$/, '')
    .replace(/\s+at\s+\d{1,2}:\d{2}\s*[AP]M$/i, '')
    .trim();
}

const POST_AGE =
  /^(?:just now|\d+\s?(?:m|h|d|w|y|min|mins|hr|hrs)|yesterday(?: at .+)?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.? \d{1,2}(?:,? \d{4})?(?: at .+)?)(?:\s*[·•].*)?$/i;
const SPONSORED = /^(sponsored|paid partnership\b.*)\s*[·•]?.*$/i;
const SUGGESTED = /^(suggested for you|suggested post|people you may know)$/i;
const COUNT_ONLY = /^[\d.,]+\s?[KMB]?(\s+(reactions?|comments?|shares?|views?|plays?|likes?))?$/i;
const MEDIA = /^(photo|image|video|play video|may be an? .+|reel)\b/i;
const CHROME =
  /^(like|liked|comment|share|send|follow|following|join|more|see more|see translation|hide post|close|add friend|public|shared with .+|options for this post|actions for this post|·|•|verified( account)?|sponsored)$/i;
