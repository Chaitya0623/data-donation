import { compactMetrics, parsePostedAt, SHORT_AGO } from './metadata.ts';
import { countOf, inReadingOrder, label, labels } from './nodes.ts';
import type { ParsedPost, PostKind, Snapshot, SnapshotNode } from './types';

/**
 * LinkedIn (com.linkedin.android) parser. FIRST DRAFT: written from the
 * labels LinkedIn's Android app gives screen readers, not yet checked against
 * real snapshots. Tune it with captures before trusting the numbers, and add
 * each real layout as a fixture in test/linkedin.test.ts.
 *
 * A feed post reads, top to bottom:
 *   sometimes a context line ("Jane Doe likes this", "Suggested")
 *   the author's name, then their connection degree ("• 2nd")
 *   their headline ("Product Manager at Acme")
 *   the post age ("2h • Edited •") or "Promoted"
 *   the post text, ending "…more"
 *   counts ("123 reactions", "Jane Doe and 120 others", "12 comments", "3 reposts")
 *   buttons: Like, Comment, Repost, Send
 *
 * Never kept: the context line (it names the donor's connections), the
 * connection degree, and the headline. LinkedIn shows names, not usernames,
 * so `authorHandle` holds the name.
 */
export function parseLinkedIn(snapshot: Snapshot): ParsedPost[] {
  const nodes = inReadingOrder(snapshot.nodes);
  const headers = nodes
    .map((node, index) => ({ node, index }))
    .filter(({ node }) => isPostAge(label(node)) || PROMOTED.test(label(node)));

  const posts: ParsedPost[] = [];
  headers.forEach(({ index }, position) => {
    const start = groupStart(nodes, index);
    const author = authorIn(nodes.slice(start, index));
    if (!author) return;
    const nextStart = headers[position + 1] ? groupStart(nodes, headers[position + 1].index) : nodes.length;
    const block = nodes.slice(index, Math.max(index + 1, nextStart));
    const header = nodes.slice(start, index + 1).flatMap(labels);
    const all = block.flatMap(labels);
    const ageLabel = label(nodes[index]);
    const postedLabel = isPostAge(ageLabel) ? ageLabel.split(/\s*•\s*/)[0] : undefined;

    posts.push({
      platform: 'linkedin',
      authorHandle: author,
      authorName: author,
      text: pickText(block),
      isSponsored: header.some((value) => PROMOTED.test(value)),
      seenAt: snapshot.at,
      kind: kindOf(all),
      postedLabel,
      postedAt: parsePostedAt(postedLabel, snapshot.at),
      suggested: header.some((value) => /^suggested$/i.test(value)) || undefined,
      verified: header.some((value) => /^verified\b/i.test(value)) || undefined,
      metrics: compactMetrics({
        likes: countOf(all, /reactions?|likes?/) ?? othersCount(all),
        comments: countOf(all, /comments?/),
        reposts: countOf(all, /reposts?/),
        views: countOf(all, /views?|impressions?/),
      }),
    });
  });
  return posts;
}

/** "2h • Edited •", "3d •", "1mo" */
function isPostAge(value: string): boolean {
  return SHORT_AGO.test(value.split(/\s*•\s*/)[0].toLowerCase());
}

/** The first node of a post's header: just after the previous post's buttons. */
function groupStart(nodes: SnapshotNode[], index: number): number {
  let start = index;
  while (start > 0 && index - start < 6 && !ACTION.test(label(nodes[start - 1]))) start -= 1;
  return start;
}

/** The author: the first header label that is not context, degree or chrome. */
function authorIn(header: SnapshotNode[]): string | undefined {
  for (const node of header) {
    const value = label(node);
    if (!value || CONTEXT.test(value) || DEGREE.test(value) || PROMOTED.test(value) || CHROME.test(value)) continue;
    // The previous post's counts ("579 reactions", "12 comments") sit above some headers.
    if (/^[\d.,]+\s?[KMB]?\s+\w+$/i.test(value) || / and [\d,]+ others?$/i.test(value)) continue;
    // "Jane Doe, Premium • 2nd" or "Jane Doe • 2nd"
    const name = value.split(/\s*[•,]\s*/)[0].replace(/^view\s+/i, '').replace(/[’']s profile$/i, '').trim();
    if (name.length >= 2 && name.length <= 80) return name;
    return undefined;
  }
  return undefined;
}

function pickText(block: SnapshotNode[]): string | undefined {
  const text = block
    .slice(1)
    .map(label)
    .filter(
      (value) =>
        value.length >= 12 &&
        !ACTION.test(value) &&
        !CHROME.test(value) &&
        !isPostAge(value) &&
        !/^[\d.,]+\s?[KMB]?\s+(reactions?|comments?|reposts?|likes?|views?|impressions?)$/i.test(value) &&
        !/ and [\d.,]+ others?$/i.test(value),
    )
    .sort((a, b) => b.length - a.length)[0];
  return text?.replace(/\s*(?:…|\.\.\.)\s*(see )?more$/i, '').trim() || undefined;
}

/** "Jane Doe and 120 others" reacted: 121. */
function othersCount(values: string[]): number | undefined {
  for (const value of values) {
    const match = / and ([\d,]+) others?$/i.exec(value);
    if (match) return Number(match[1].replace(/,/g, '')) + 1;
  }
  return undefined;
}

function kindOf(values: string[]): PostKind | undefined {
  if (values.some((value) => /^(video|play video|video player)\b/i.test(value))) return 'video';
  if (values.some((value) => /^(document|carousel)\b/i.test(value))) return 'carousel';
  if (values.some((value) => /^(image|photo)\b/i.test(value))) return 'photo';
  return undefined;
}

const PROMOTED = /^promoted\b/i;
const ACTION = /^(like|comment|repost|send|share)$/i;
const DEGREE = /^[•·]?\s*(1st|2nd|3rd\+?|out of network)$/i;
const CONTEXT =
  /(likes this|loves this|celebrates this|supports this|finds this (funny|insightful)|commented on this|reposted this|follows .+|^suggested$|^recommended for you$)/i;
const CHROME =
  /^(follow|following|connect|more|see more|…more|open control menu|hide post|dismiss|premium|verified\b.*|edited|[•·])$/i;
