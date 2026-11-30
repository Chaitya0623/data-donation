import type { ParsedPost, Snapshot, SnapshotNode } from './types';

/**
 * YouTube (com.google.android.youtube 21.x) parser, written against real
 * screens captured on 2026-11-30. YouTube rarely sets view ids on feed
 * content, so this reads the content descriptions TalkBack uses:
 *
 *  - Video card (home, search, related, subscriptions), one description:
 *      "TITLE - 10 minutes, 28 seconds -  - Reuters, Verified - 73 thousand views - 1 day ago - play video"
 *  - Shorts: "Go to channel @handle", with the title just below it.
 *  - Feed ad card: "ADVERTISER\nAd\n4.3 stars\nFREE", headline below.
 *  - Pre-roll ad: text "Sponsored" (id ad_progress_text), advertiser after it.
 *
 * The watch page of a video the donor opened (title + "@handle" text views) is
 * deliberately NOT parsed: what someone chose to watch is their own action,
 * which is never donated. The cards under the player are feed exposure and are.
 */
export function parseYouTube(snapshot: Snapshot): ParsedPost[] {
  const nodes = snapshot.nodes;
  const posts: ParsedPost[] = [];
  const at = snapshot.at;

  for (const node of nodes) {
    const card = parseVideoCard(node.d);
    if (card) posts.push({ platform: 'youtube', ...card, isSponsored: false, seenAt: at });
  }

  nodes.forEach((node, index) => {
    const short = SHORTS_CHANNEL.exec(node.d ?? '');
    if (!short) return;
    const title = nodes
      .slice(index + 1)
      .find(
        (candidate) =>
          candidate.b[1] >= node.b[1] &&
          candidate.b[1] - node.b[1] < SHORTS_TITLE_GAP_PX &&
          isContent(candidate.d ?? candidate.t),
      );
    posts.push({
      platform: 'youtube',
      authorHandle: short[1],
      text: clean(title?.d ?? title?.t),
      isSponsored: false,
      seenAt: at,
    });
  });

  nodes.forEach((node, index) => {
    const ad = FEED_AD.exec(node.d ?? '');
    if (!ad) return;
    const headline = nodes
      .slice(index + 1)
      .find(
        (candidate) =>
          candidate.b[1] - node.b[1] < AD_HEADLINE_GAP_PX &&
          (candidate.t ?? '').length >= MIN_HEADLINE &&
          isContent(candidate.t),
      );
    posts.push({ platform: 'youtube', authorHandle: ad[1].trim(), text: clean(headline?.t), isSponsored: true, seenAt: at });
  });

  const preRoll = nodes.findIndex((node) => node.id === 'ad_progress_text' && /^sponsored$/i.test(node.t ?? ''));
  if (preRoll >= 0) {
    const advertiser = nodes
      .slice(preRoll + 1)
      .find((node) => !!node.t && node.t === node.d && node.t.length >= 3 && isContent(node.t));
    if (advertiser?.t) {
      posts.push({ platform: 'youtube', authorHandle: advertiser.t, isSponsored: true, seenAt: at });
    }
  }

  return dedupe(posts);
}

const VIEWS = /^(no|[\d.,]+\s*(thousand|million|billion|[KMB])?)\s+(views?|watching)$/i;
const DURATION = /^(\d+ (hours?|minutes?|seconds?),?\s*)+$/i;
const SHORTS_CHANNEL = /^Go to channel @([A-Za-z0-9._-]{3,30})$/;
const FEED_AD = /^([^\n]{2,80})\nAd\n/;
const SHORTS_TITLE_GAP_PX = 250;
const AD_HEADLINE_GAP_PX = 250;
const MIN_HEADLINE = 12;

/** Controls and labels that are never a title, channel or advertiser. */
const NOT_CONTENT =
  /^(@\S+|featured|subscribe( to .*)?|go to channel.*|like this video.*|dislike this video|view [\d,]+ comments|comments?|share( this video)?|save|remix.*|see more videos using this sound|install|free|learn more|visit advertiser|skip( ad)?|live|sponsored.*|action menu|more (options|actions)|search|home|shorts|create|you|[\d.,]+[KMB]?|[\d.]+ stars|\d+ minutes? \d+ seconds? of .*|.*\bsubscribers\b.*)$/i;

function isContent(value: string | undefined): boolean {
  const text = (value ?? '').trim();
  return text.length > 0 && !NOT_CONTENT.test(text);
}

/** Parses a video card description, or returns null if it is not one. */
export function parseVideoCard(description: string | undefined): { authorHandle: string; authorName: string; text: string } | null {
  if (!description || !description.includes(' - ')) return null;
  const segments = description.split(' - ').map((segment) => segment.trim());
  const views = segments.findIndex((segment) => VIEWS.test(segment));
  if (views < 1) return null;

  // Home feed: "TITLE - DURATION - Go to channel NAME - NAME[, Verified] - VIEWS ...".
  // The name is repeated, which also handles names that contain " - "
  // ("Max Velocity - Severe Weather Center").
  // Collaborations repeat it as "NAME and 2 more".
  const goTo = / - Go to channel (.+?) - \1(?: and \d+ more)?(?:,\s*Verified)? - /.exec(description);
  if (goTo) {
    const title = trimTitle(description.slice(0, goTo.index).split(' - '));
    return title ? { authorHandle: goTo[1].trim(), authorName: goTo[1].trim(), text: title } : null;
  }

  // Search and related lists: "TITLE - DURATION -  - NAME[, Verified] - VIEWS ...".
  const channel = segments[views - 1].replace(/,\s*verified$/i, '').trim();
  if (!channel || /^go to channel/i.test(channel)) return null;
  const title = trimTitle(segments.slice(0, views - 1));
  return title ? { authorHandle: channel, authorName: channel, text: title } : null;
}

/** Drops the trailing duration / empty / "LIVE" segments; keeps " - " inside titles. */
function trimTitle(parts: string[]): string {
  const titleParts = parts.map((part) => part.trim());
  while (
    titleParts.length &&
    (titleParts[titleParts.length - 1] === '' ||
      DURATION.test(titleParts[titleParts.length - 1]) ||
      /^(live|shorts?)$/i.test(titleParts[titleParts.length - 1]))
  ) {
    titleParts.pop();
  }
  return titleParts.join(' - ').trim();
}

function clean(value: string | undefined): string | undefined {
  const text = value?.replace(/\s+/g, ' ').trim();
  return text || undefined;
}

function dedupe(posts: ParsedPost[]): ParsedPost[] {
  const seen = new Set<string>();
  return posts.filter((post) => {
    const key = `${post.authorHandle.toLowerCase()}|${(post.text ?? '').slice(0, 60).toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export type { SnapshotNode };
