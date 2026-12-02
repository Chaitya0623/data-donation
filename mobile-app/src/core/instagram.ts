import type { ParsedPost, Snapshot, SnapshotNode } from './types';

/**
 * Instagram (com.instagram.android, December 2026) parser, written against
 * real Home-feed screens. Feed posts carry these accessibility labels:
 *
 *  - Header (id row_feed_profile_header), description:
 *      "garyhershorn posted a carousel November 24"
 *      "oakleymeta posted a photo in Whistler Village 1 day ago"
 *  - Media (id row_feed_photo_imageview), description, often on the same row:
 *      "Suggested Reel by Adam Mosseri, 13,163 likes, 1,114 comments, 13 hours ago"
 *  - Under the header (id secondary_label): music, place, or "Sponsored".
 *  - Caption: an unlabelled text view starting with the handle, whose first
 *    child is the handle alone:
 *      "garyhershorn The full Beaver Supermoon rises behin… more"
 *
 * Header and caption sit a screen apart, so one snapshot often has only one
 * of them; mergeSightings joins the two (see joinsCompanion in sightings.ts).
 *
 *  - Reels tab: id clips_author_username holds the handle; the Follow button
 *    next to it reads "Follow DISPLAY NAME". Below come the sound
 *    ("Artist · Song") and the caption ("Cookie Fries! The cutest … "), both
 *    unlabelled descriptions.
 *
 * Not parsed: the story tray (whose first entry is the donor's own story),
 * "Suggested for you" account cards, and comments.
 */
export function parseInstagram(snapshot: Snapshot): ParsedPost[] {
  const nodes = snapshot.nodes;
  // A sheet (comments, likes) over the feed: the service skips these; so do we.
  if (nodes.some((node) => node.id === 'background_dimmer')) return [];
  const at = snapshot.at;
  const headers: { handle: string; top: number; post: ParsedPost }[] = [];

  nodes.forEach((node, index) => {
    if (node.id !== 'row_feed_profile_header') return;
    const match = HEADER.exec(node.d ?? '');
    if (!match) return;
    const top = node.b[1];
    // The media label is written right before (or after) its own header. A
    // post scrolled off the top can share the header's clipped top edge, so
    // position alone is not enough.
    const media = [nodes[index - 1], nodes[index + 1]].find(
      (other) => other?.id === 'row_feed_photo_imageview' && Math.abs(other.b[1] - top) <= ROW_SLACK_PX,
    );
    const name = MEDIA_BY.exec(media?.d ?? '')?.[1]?.trim();
    const isSponsored = nodes.some(
      (other) =>
        other.b[1] >= top - ROW_SLACK_PX &&
        other.b[1] - top < SPONSORED_GAP_PX &&
        SPONSORED.test((other.t ?? other.d ?? '').trim()),
    );
    headers.push({
      handle: match[1],
      top,
      post: {
        platform: 'instagram',
        authorHandle: match[1],
        authorName: name && name !== match[1] && !PRIVATE_USE.test(name) ? name : undefined,
        isSponsored,
        seenAt: at,
      },
    });
  });

  const posts = headers.map((header) => header.post);

  nodes.forEach((node, index) => {
    if (node.id) return;
    const caption = parseCaption(node, nodes[index + 1]);
    if (!caption) return;
    // The nearest header above, if it is on screen, is the same post.
    const owner = headers
      .filter((header) => header.top < node.b[1] && header.handle === caption.handle)
      .sort((a, b) => b.top - a.top)[0];
    const between = owner && headers.some((header) => header.top > owner.top && header.top < node.b[1]);
    if (owner && !between && !owner.post.text) {
      owner.post.text = caption.text;
    } else {
      posts.push({ platform: 'instagram', authorHandle: caption.handle, text: caption.text, isSponsored: false, seenAt: at });
    }
  });

  // Reels tab: one full-screen reel; the next one slides in from below.
  for (const author of nodes) {
    if (author.id !== 'clips_author_username') continue;
    const handle = (author.t ?? '').trim();
    if (!HANDLE.test(handle)) continue;
    const top = author.b[1];
    const captionNode = nodes.find(
      (other) =>
        !other.id &&
        !other.t &&
        !!other.d &&
        other.b[1] > top &&
        other.b[1] - top < REEL_CAPTION_GAP_PX &&
        !(AUDIO.test(other.d) && !other.d.endsWith('…')),
    );
    const follow = nodes.find(
      (other) => other.id === 'inline_follow_button' && Math.abs(other.b[1] - top) < ROW_SLACK_PX * 5,
    );
    const name = /^Follow (.+)$/.exec(follow?.d ?? '')?.[1]?.trim();
    posts.push({
      platform: 'instagram',
      authorHandle: handle,
      authorName: name && name.toLowerCase() !== handle && !PRIVATE_USE.test(name) ? name : undefined,
      text: cleanText(captionNode?.d ?? '') || undefined,
      isSponsored: nodes.some(
        (other) => Math.abs(other.b[1] - top) < SPONSORED_GAP_PX && SPONSORED.test((other.t ?? other.d ?? '').trim()),
      ),
      seenAt: at,
    });
  }

  return posts;
}

function cleanText(value: string): string {
  return value
    .replace(/[\u2063\u200B]/g, '')
    .replace(/\s*…\s*(more)?$/, '…')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "HANDLE CAPTION", followed by a child node that is the handle alone. */
export function parseCaption(
  node: SnapshotNode,
  next: SnapshotNode | undefined,
): { handle: string; text: string } | null {
  const value = node.t;
  const handle = next?.d?.trim();
  if (!value || !handle || next?.t || !HANDLE.test(handle)) return null;
  if (!value.startsWith(`${handle} `)) return null;
  const text = cleanText(value.slice(handle.length + 1));
  return text ? { handle, text } : null;
}

const HANDLE = /^[a-z0-9._]{1,30}$/;
const HEADER = /^([a-z0-9._]{1,30}) posted an? (?:video|photo|carousel|reel|post)\b/;
const MEDIA_BY = /^(?:Suggested )?(?:Reel|Photo|Video|Carousel|Post)s? by (.+?), [\d,.]+[KM]? likes?/;
const SPONSORED = /^(sponsored|paid partnership( with .+)?|ad)$/i;
/** Icon-font glyphs (e.g. a logo in place of a name). */
const PRIVATE_USE = /[\uE000-\uF8FF]/;
const ROW_SLACK_PX = 8;
const SPONSORED_GAP_PX = 120;
const REEL_CAPTION_GAP_PX = 200;
/** A reel's sound: "Dean Martin · Ain't That A Kick In The Head", "someone · Original audio". */
const AUDIO = /^[^·\n]{1,80} · [^·\n]{1,160}$/;
