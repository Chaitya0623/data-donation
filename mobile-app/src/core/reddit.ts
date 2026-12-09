import { compactMetrics, parsePostedAt, SHORT_AGO } from './metadata.ts';
import { countOf, inReadingOrder, label, labels } from './nodes.ts';
import type { ParsedPost, PostKind, Snapshot, SnapshotNode } from './types';

/**
 * Reddit (com.reddit.frontpage) parser. FIRST DRAFT: written from the labels
 * Reddit's Android app gives screen readers, not yet checked against real
 * snapshots. Tune it with captures before trusting the numbers, and add each
 * real layout as a fixture in test/reddit.test.ts.
 *
 * A feed card reads, top to bottom:
 *   the community ("r/AskHistorians"), sometimes with the age in the same
 *     label ("r/pics • 5h"), or the advertiser ("u/AcmeCloud") on ads
 *   the post age ("5h", "• 5h", "5 hours ago")
 *   "Promoted" on ads
 *   the title, then sometimes a body preview
 *   "Image", "Video", "Gallery" or a link domain
 *   counts: "1.2k upvotes" / "Upvote, 1.2k", "45 comments", "Share"
 *
 * A card can also be one merged description, as Compose often builds it:
 * "r/pics, 5 hours ago, Sunset over the lake, 1.2k upvotes, 45 comments".
 *
 * The home feed names the community, not the poster, so `authorHandle` holds
 * "r/community" (or "u/advertiser" on ads). Usernames of posters are not kept.
 */
export function parseReddit(snapshot: Snapshot): ParsedPost[] {
  const nodes = inReadingOrder(snapshot.nodes);
  const headers = nodes
    .map((node, index) => ({ index, header: headerOf(label(node)) }))
    .filter((entry): entry is { index: number; header: Header } => !!entry.header);

  const posts: ParsedPost[] = [];
  headers.forEach(({ index, header }, position) => {
    const end = headers[position + 1]?.index ?? nodes.length;
    const block = nodes.slice(index, end);
    if (header.merged) {
      posts.push(fromMerged(header, label(nodes[index]), block, snapshot.at));
      return;
    }
    const all = block.flatMap(labels);
    const age = header.age ?? all.slice(1, 5).map(ageOf).find(Boolean);
    posts.push({
      platform: 'reddit',
      authorHandle: header.author,
      authorName: header.author,
      text: pickText(block.slice(1)),
      isSponsored: header.promoted || all.some((value) => PROMOTED.test(value)),
      seenAt: snapshot.at,
      kind: kindOf(all),
      postedLabel: age,
      postedAt: postedAt(age, snapshot.at),
      metrics: metricsOf(all),
    });
  });
  // A card with no age and no counts is a community link or a sidebar entry, not a post.
  return posts.filter((post) => post.postedLabel || post.isSponsored || post.metrics);
}

type Header = { author: string; age?: string; promoted: boolean; merged: boolean };

/** "r/pics", "r/pics • 5h", "u/AcmeCloud • Promoted", or a merged card description. */
function headerOf(value: string): Header | undefined {
  const parts = value.split(/\s*[•·,]\s*/).filter(Boolean);
  const author = /^(?:in\s+)?([ru]\/[A-Za-z0-9_-]{2,24})$/.exec(parts[0] ?? '')?.[1];
  if (!author) return undefined;
  const age = parts.slice(1, 3).map(ageOf).find(Boolean);
  return { author, age, promoted: parts.slice(1).some((part) => PROMOTED.test(part)), merged: parts.length > 3 };
}

/** "r/pics, 5 hours ago, Sunset over the lake, 1.2k upvotes, 45 comments" */
function fromMerged(header: Header, value: string, block: SnapshotNode[], seenAt: number): ParsedPost {
  const parts = value.split(/\s*,\s*/).slice(1);
  const all = [...parts, ...block.slice(1).flatMap(labels)];
  const text = parts.filter((part) => !ageOf(part) && !isCount(part) && !PROMOTED.test(part) && !CHROME.test(part)).sort((a, b) => b.length - a.length)[0];
  return {
    platform: 'reddit',
    authorHandle: header.author,
    authorName: header.author,
    text: text || pickText(block.slice(1)),
    isSponsored: header.promoted || all.some((part) => PROMOTED.test(part)),
    seenAt,
    kind: kindOf(all),
    postedLabel: header.age,
    postedAt: postedAt(header.age, seenAt),
    metrics: metricsOf(all),
  };
}

/** "5h", "• 5h", "5h ago", "5 hours ago": the label as shown, without the bullet. */
function ageOf(value: string): string | undefined {
  const clean = value.replace(/^[•·]\s*/, '').trim();
  if (SHORT_AGO.test(clean.replace(/\s+ago$/i, '').toLowerCase())) return clean;
  if (/^\d+\s+(second|minute|hour|day|week|month|year)s?\s+ago$/i.test(clean)) return clean;
  return undefined;
}

function postedAt(age: string | undefined, seenAt: number): number | undefined {
  if (!age) return undefined;
  return /\s+ago$/i.test(age) && !SHORT_AGO.test(age.replace(/\s+ago$/i, '').toLowerCase())
    ? parsePostedAt(age, seenAt)
    : parsePostedAt(age.replace(/\s+ago$/i, ''), seenAt);
}

function pickText(block: SnapshotNode[]): string | undefined {
  // The title comes first; a body preview may follow. Keep the first real line.
  for (const node of block) {
    const value = label(node);
    if (value.length < 4 || CHROME.test(value) || PROMOTED.test(value) || ageOf(value) || isCount(value)) continue;
    if (headerOf(value) || ACTION.test(value) || MEDIA.test(value) || DOMAIN.test(value)) continue;
    return value;
  }
  return undefined;
}

function metricsOf(values: string[]): ParsedPost['metrics'] {
  return compactMetrics({
    likes: countOf(values, /upvotes?|votes?|points?/) ?? buttonCount(values, /^(upvote|vote)/i),
    comments: countOf(values, /comments?/) ?? buttonCount(values, /^comments?\b/i),
    shares: countOf(values, /shares?/),
    views: countOf(values, /views?/),
  });
}

/** "Upvote, 1.2k" or "Comments, 45": the button's own count. */
function buttonCount(values: string[], button: RegExp): number | undefined {
  for (const value of values) {
    if (!button.test(value)) continue;
    const match = /[,:]\s*([\d.,]+\s?[kKmM]?)$/.exec(value);
    if (match) return countOf([`${match[1].replace(/\s/g, '')} n`], /n/);
  }
  return undefined;
}

function isCount(value: string): boolean {
  return /^[\d.,]+\s?[KMB]?\s+(upvotes?|votes?|points?|comments?|shares?|views?)$/i.test(value);
}

function kindOf(values: string[]): PostKind | undefined {
  if (values.some((value) => /^(video|play video|video player)\b/i.test(value))) return 'video';
  if (values.some((value) => /^gallery\b/i.test(value))) return 'carousel';
  if (values.some((value) => /^(image|photo)\b/i.test(value))) return 'photo';
  return undefined;
}

const PROMOTED = /^promoted$/i;
const ACTION = /^(upvote|downvote|vote|comments?|share|award|give award|more options|join)\b/i;
const MEDIA = /^(video|play video|video player|gallery|image|photo)\b/i;
const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i;
const CHROME = /^(join|joined|more|see more|read more|nsfw|spoiler|pinned|hide|learn more|sign up|install|shop now)$/i;
