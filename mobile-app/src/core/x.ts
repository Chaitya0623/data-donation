import { compactMetrics, parseCount, parsePostedAt } from './metadata.ts';
import type { ParsedPost, PostKind, PostMetrics, Snapshot, SnapshotNode } from './types';

/**
 * X (com.twitter.android) parser, written against real Home-timeline screens
 * captured on a phone on 2026-12-08. X sets no view ids on posts, so this
 * reads the labels in tree order (screen positions jump around mid-scroll):
 *
 *   header:  NAME (description and text), "Verified" or "Verified Business",
 *            an affiliate badge ("SpaceX"), "@handle", "· 10h" (or "Ad"),
 *            then "Explain this post with Grok" and "Post options"
 *   body:    "Translated from …", "Show original", "Parody account", the text,
 *            then media: "Image", "Video" or "GIF"
 *   quote:   NAME, "@handle", "· 2d" with no "Post options" after it, then the
 *            quoted text (id nested_quote_body)
 *   counts:  "Reply" 67, "Repost" 30, "Like" 997, "Impressions" 875K,
 *            "Bookmark", "Share" (a count is left out when it is zero)
 *   above a repost: "NRG Rocket League reposted"
 *
 * Not recorded: posts whose header shows no @handle (some business accounts),
 * since Arbiter checks authors by handle; and which tab is showing. X's tab
 * bar (For you, Following, lists) does not report the selected tab.
 */
export function parseX(snapshot: Snapshot): ParsedPost[] {
  const nodes = snapshot.nodes;
  const anchors = nodes.map((node, index) => (isAnchor(nodes, index) ? index : -1)).filter((index) => index >= 0);

  const posts: ParsedPost[] = [];
  anchors.forEach((anchor, position) => {
    const header = headerOf(nodes, anchor);
    if (!header.handle) return;
    const end = anchors[position + 1] !== undefined ? headerStart(nodes, anchors[position + 1]) : nodes.length;
    const body = nodes.slice(anchor + 1, end);
    const age = (nodes[anchor].t ?? '').replace(/^·\s*/, '').trim();
    const isAd = age === 'Ad';

    posts.push({
      platform: 'x',
      authorHandle: header.handle,
      authorName: header.name,
      text: textOf(body),
      isSponsored: isAd,
      seenAt: snapshot.at,
      kind: kindOf(body),
      verified: header.verified || undefined,
      postedLabel: isAd ? undefined : age,
      postedAt: isAd ? undefined : parsePostedAt(age, snapshot.at),
      metrics: metricsOf(body),
    });
  });
  return posts;
}

/** "· 10h" or "Ad" in a post's own header: followed by Grok or "Post options". */
function isAnchor(nodes: SnapshotNode[], index: number): boolean {
  const text = nodes[index].t?.trim() ?? '';
  if (!AGE.test(text) && text !== 'Ad') return false;
  return nodes.slice(index + 1, index + 4).some((node) => POST_BUTTONS.test(node.d ?? ''));
}

/**
 * The first node of the header that ends at `anchor`: back over "@handle",
 * badges and description-only nodes to the name (a text node), and the
 * description that repeats it.
 */
function headerStart(nodes: SnapshotNode[], anchor: number): number {
  let index = anchor - 1;
  while (index >= 0 && anchor - index <= 5 && isBadgeOrHandle(nodes[index])) index -= 1;
  if (index < 0 || !nodes[index].t || nodes[index].id) return anchor;
  const name = nodes[index].t;
  if (index > 0 && !nodes[index - 1].t && nodes[index - 1].d === name) index -= 1;
  return index;
}

function isBadgeOrHandle(node: SnapshotNode): boolean {
  if (node.id) return false;
  if (node.t) return HANDLE.test(node.t.trim());
  return !!node.d && !ACTION.test(node.d) && !MEDIA.test(node.d) && !POST_BUTTONS.test(node.d);
}

function headerOf(nodes: SnapshotNode[], anchor: number): { name?: string; handle?: string; verified: boolean } {
  const parts = nodes.slice(headerStart(nodes, anchor), anchor);
  const handleNode = parts.find((node) => HANDLE.test(node.t ?? ''));
  const name = parts.find((node) => node.t && !HANDLE.test(node.t))?.t?.trim();
  return {
    handle: handleNode?.t?.trim().slice(1),
    name,
    verified: parts.some((node) => BADGE.test(node.d ?? '')),
  };
}

/** The post's own text: before its media, its counts or a quoted post. */
function textOf(body: SnapshotNode[]): string | undefined {
  for (const node of body) {
    if (MEDIA.test(node.d ?? '') || ACTION.test(node.d ?? '') || node.id === 'nested_quote_body') return undefined;
    if (node.id === 'home_navigation_bar_title' || node.d === 'Post') return undefined;
    const text = node.t?.trim();
    if (!text) continue;
    if (HANDLE.test(text)) return undefined; // a quoted post's header
    if (CHROME.test(text)) continue;
    return text.replace(/\s*…\s*show more$/i, '').trim() || undefined;
  }
  return undefined;
}

function kindOf(body: SnapshotNode[]): PostKind | undefined {
  const media: string[] = [];
  for (const node of body) {
    if (ACTION.test(node.d ?? '')) break;
    if (MEDIA.test(node.d ?? '')) media.push(node.d ?? '');
  }
  if (media.some((value) => value === 'Video' || value === 'GIF')) return 'video';
  if (media.length > 1) return 'carousel';
  if (media.length === 1) return 'photo';
  return body.some((node) => ACTION.test(node.d ?? '')) ? 'post' : undefined;
}

/** The first counts row of the post: each button's count follows it. */
function metricsOf(body: SnapshotNode[]): PostMetrics | undefined {
  const start = body.findIndex((node) => node.d === 'Reply');
  if (start < 0) return undefined;
  const metrics: PostMetrics = {};
  for (let index = start; index < Math.min(body.length, start + 12); index += 1) {
    const key = COUNT_KEY[body[index].d ?? ''];
    if (!key) continue;
    const next = body[index + 1];
    const count = next && !next.d && /^[\d.,]+[KMB]?$/.test(next.t ?? '') ? parseCount(next.t) : undefined;
    metrics[key] = count ?? 0;
    if (body[index].d === 'Share') break;
  }
  return compactMetrics(metrics);
}

const AGE = /^·\s*(\d+[smhd]|[A-Z][a-z]{2} \d{1,2}(, \d{4})?)$/;
const HANDLE = /^@[A-Za-z0-9_]{1,15}$/;
const BADGE = /^verified( business| government| organization)?$/i;
const POST_BUTTONS = /^(explain this post with grok|post options)$/i;
const MEDIA = /^(image|video|gif)$/i;
const ACTION = /^(reply|repost|like|impressions|bookmark|share)$/i;
const COUNT_KEY: Record<string, keyof PostMetrics> = {
  Reply: 'comments',
  Repost: 'reposts',
  Like: 'likes',
  Impressions: 'views',
};
const CHROME =
  /^(translated from .+|show original|show translation|parody account|commentary account|fan account|from [a-z0-9.-]+\.[a-z]{2,}|.+ and \d+ others?|show more|show this thread|unmute|play|\.)$/i;
