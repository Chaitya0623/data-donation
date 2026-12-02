import { compactMetrics, parseCount, parsePostedAt, POSTED_AGO } from './metadata.ts';
import type { ParsedPost, PostKind, PostMetrics, Snapshot, SnapshotNode } from './types';

/**
 * Instagram (com.instagram.android, December 2026) parser, written against
 * real Home-feed screens. Feed posts carry these accessibility labels:
 *
 *  - Header (id row_feed_profile_header), description:
 *      "garyhershorn posted a carousel November 24"
 *      "oakleymeta posted a photo in Whistler Village 1 day ago"
 *  - Author (id row_feed_photo_profile_name): "facebook  and jackprobasco"
 *    for a collaboration.
 *  - Media (id row_feed_photo_imageview), description, often on the same row:
 *      "Suggested Reel by Adam Mosseri, 13,163 likes, 1,114 comments, 13 hours ago"
 *  - Under the header (id secondary_label): music ("Artist · Song"), place,
 *    "Suggested for you" or "Sponsored".
 *  - Button row under the media: Like, count, Comment, count, Repost, count,
 *    "Send post. 29K shares. ...", count, Save.
 *  - Caption: an unlabelled text view starting with the handle, whose first
 *    child is the handle alone:
 *      "garyhershorn The full Beaver Supermoon rises behin… more"
 *    followed by the post age ("1 day ago").
 *
 * Header and caption sit a screen apart, so one snapshot often has only one
 * of them; mergeSightings joins the two (see findCompanion in sightings.ts).
 *
 *  - Reels tab: id clips_author_username holds the handle; the Follow button
 *    next to it reads "Follow DISPLAY NAME". Below come the sound
 *    ("Artist · Song") and the caption ("Cookie Fries! The cutest … "), both
 *    unlabelled descriptions. Counts: "Like number is 911084. View likes",
 *    "Comment number is 1408", "Reposted 70269 times", "Reshare number is
 *    136975", "Save number is 197538".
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
    const header = parseHeader(node.d);
    if (!header) return;
    const top = node.b[1];
    // The media label is written right before (or after) its own header. A
    // post scrolled off the top can share the header's clipped top edge, so
    // position alone is not enough.
    const media = [nodes[index - 1], nodes[index + 1]].find(
      (other) => other?.id === 'row_feed_photo_imageview' && Math.abs(other.b[1] - top) <= ROW_SLACK_PX,
    );
    const mediaLabel = parseMediaLabel(media?.d);
    const nearHeader = nodes.filter((other) => other.b[1] >= top - ROW_SLACK_PX && other.b[1] - top < SPONSORED_GAP_PX);
    const labels = nearHeader.map((other) => (other.t ?? other.d ?? '').trim());
    const secondary = nearHeader
      .filter((other) => other.id === 'secondary_label')
      .map((other) => (other.t ?? other.d ?? '').trim());
    const profileName = nearHeader.find((other) => other.id === 'row_feed_photo_profile_name');
    const name = mediaLabel?.name;
    const posted = header.posted ?? mediaLabel?.posted;

    headers.push({
      handle: header.handle,
      top,
      post: {
        platform: 'instagram',
        authorHandle: header.handle,
        authorName: name && name !== header.handle && !PRIVATE_USE.test(name) ? name : undefined,
        isSponsored: labels.some((label) => SPONSORED.test(label)),
        seenAt: at,
        kind: header.kind,
        location: header.location,
        postedLabel: posted,
        postedAt: parsePostedAt(posted, at),
        suggested: mediaLabel?.suggested || secondary.some((label) => /^suggested for you$/i.test(label)) || undefined,
        audio: secondary.find((label) => AUDIO.test(label)),
        collaborators: parseCollaborators(profileName?.t ?? profileName?.d, header.handle),
        metrics: mediaLabel?.metrics,
      },
    });
  });

  const posts = headers.map((header) => header.post);
  const captions: { top: number; post: ParsedPost }[] = [];

  nodes.forEach((node, index) => {
    if (node.id) return;
    const caption = parseCaption(node, nodes[index + 1]);
    if (!caption) return;
    // The nearest header above, if it is on screen, is the same post.
    const owner = headers
      .filter((header) => header.top < node.b[1] && header.handle === caption.handle)
      .sort((a, b) => b.top - a.top)[0];
    const between = owner && headers.some((header) => header.top > owner.top && header.top < node.b[1]);
    // The post age follows the caption: "1 day ago", "October 18".
    const age = nodes
      .slice(index + 1, index + 8)
      .find((other) => !other.id && !!other.t && other.b[1] > node.b[1] && POSTED_ONLY.test(other.t.trim()))
      ?.t?.trim();
    let post: ParsedPost;
    if (owner && !between && !owner.post.text) {
      post = owner.post;
      post.text = caption.text;
    } else {
      post = { platform: 'instagram', authorHandle: caption.handle, text: caption.text, isSponsored: false, seenAt: at };
      posts.push(post);
    }
    if (age && !post.postedLabel) {
      post.postedLabel = age;
      post.postedAt = parsePostedAt(age, at);
    }
    captions.push({ top: node.b[1], post });
  });

  // Button rows: counts belong to the caption just below, or else to the
  // header above.
  for (const row of parseButtonRows(nodes)) {
    const caption = captions.find((entry) => entry.top > row.top && entry.top - row.top < BUTTONS_TO_CAPTION_PX);
    const header = headers.filter((entry) => entry.top < row.top).sort((a, b) => b.top - a.top)[0];
    const owner = caption?.post ?? header?.post;
    if (owner) owner.metrics = compactMetrics({ ...owner.metrics, ...row.metrics });
  }

  // Reels tab: one full-screen reel; the next one slides in from below.
  const reelAuthors = nodes.filter((node) => node.id === 'clips_author_username' && HANDLE.test((node.t ?? '').trim()));
  for (const author of reelAuthors) {
    const handle = (author.t ?? '').trim();
    const top = author.b[1];
    const below = nodes.filter(
      (other) => !other.id && !other.t && !!other.d && other.b[1] > top && other.b[1] - top < REEL_CAPTION_GAP_PX,
    );
    const audio = below.find((other) => AUDIO.test(other.d ?? '') && !other.d?.endsWith('…'))?.d;
    const captionNode = below.find((other) => other.d !== audio && !REEL_CHROME.test((other.d ?? '').trim()));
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
      kind: 'reel',
      audio,
      // The counts column belongs to the reel filling the screen; while the
      // next one slides in it is unclear which, so none are taken.
      metrics: reelAuthors.length === 1 ? parseReelCounts(nodes) : undefined,
    });
  }

  return posts.map(stripUndefined);
}

/** "oakleymeta posted a photo in Whistler Village 1 day ago" */
export function parseHeader(
  label: string | undefined,
): { handle: string; kind: PostKind; location?: string; posted?: string } | null {
  const match = HEADER.exec(label ?? '');
  if (!match) return null;
  let rest = match[3].trim();
  const posted = POSTED_AGO.exec(rest)?.[1];
  if (posted) rest = rest.slice(0, rest.length - posted.length).trim();
  const location = /^in (.+)$/.exec(rest)?.[1]?.trim();
  return { handle: match[1], kind: match[2] as PostKind, location, posted };
}

/** "Suggested Reel by Adam Mosseri, 13,163 likes, 1,114 comments, 13 hours ago" */
function parseMediaLabel(
  label: string | undefined,
): { name: string; suggested: boolean; metrics?: PostMetrics; posted?: string } | null {
  const match = MEDIA_BY.exec(label ?? '');
  if (!match) return null;
  const rest = match[3];
  return {
    suggested: !!match[1],
    name: match[2].trim(),
    metrics: compactMetrics({
      likes: parseCount(/([\d,.]+[KM]?) likes?/.exec(rest)?.[1]),
      comments: parseCount(/([\d,.]+[KM]?) comments?/.exec(rest)?.[1]),
    }),
    posted: POSTED_AGO.exec(rest.trim())?.[1],
  };
}

/** "facebook  and jackprobasco" → ["jackprobasco"]. */
function parseCollaborators(value: string | undefined, handle: string): string[] | undefined {
  const others = (value ?? '')
    .replace(/ /g, ' ')
    .split(/\s+and\s+|,\s*/)
    .map((part) => part.trim())
    .filter((part) => HANDLE.test(part) && part !== handle);
  return others.length ? others : undefined;
}

function parseButtonRows(nodes: SnapshotNode[]): { top: number; metrics: PostMetrics }[] {
  const rows: { top: number; metrics: PostMetrics }[] = [];
  nodes.forEach((node, index) => {
    if (node.id !== 'row_feed_button_like') return;
    const metrics: PostMetrics = {};
    let field: keyof PostMetrics = 'likes';
    for (const next of nodes.slice(index + 1, index + 14)) {
      if (next.id === 'row_feed_button_save' || next.id === 'row_feed_button_like') break;
      if (next.id === 'row_feed_button_comment') field = 'comments';
      else if (next.d === 'Repost') field = 'reposts';
      else if (next.id === 'row_feed_button_share') {
        field = 'shares';
        const shares = parseCount(/([\d,.]+[KM]?) shares?/.exec(next.d ?? '')?.[1]);
        if (shares !== undefined) metrics.shares = shares;
      } else if (next.t && !next.d && metrics[field] === undefined) {
        const count = parseCount(next.t);
        if (count !== undefined) metrics[field] = count;
      }
    }
    const value = compactMetrics(metrics);
    if (value) rows.push({ top: node.b[1], metrics: value });
  });
  return rows;
}

function parseReelCounts(nodes: SnapshotNode[]): PostMetrics | undefined {
  const read = (id: string, pattern: RegExp) =>
    parseCount(pattern.exec(nodes.find((node) => node.id === id)?.t ?? '')?.[1]);
  return compactMetrics({
    likes: read('like_count', /^Like number is ([\d,.]+[KM]?)/),
    comments: read('comment_count', /^Comment number is ([\d,.]+[KM]?)/),
    reposts: read('repost_count', /^Reposted ([\d,.]+[KM]?) times?/),
    shares: read('ufi_text_component', /^Reshare number is ([\d,.]+[KM]?)/),
    saves: read('save_count', /^Save number is ([\d,.]+[KM]?)/),
  });
}

function stripUndefined(post: ParsedPost): ParsedPost {
  return Object.fromEntries(Object.entries(post).filter(([, value]) => value !== undefined)) as ParsedPost;
}

function cleanText(value: string): string {
  return value
    .replace(/[⁣​]/g, '')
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
const HEADER = /^([a-z0-9._]{1,30}) posted an? (video|photo|carousel|reel|post)\b(.*)$/;
const MEDIA_BY = /^(Suggested )?(?:Reel|Photo|Video|Carousel|Post)s? by (.+?), ([\d,.]+[KM]? likes?.*)$/;
const POSTED_ONLY = new RegExp(`^${POSTED_AGO.source}`, 'i');
const SPONSORED = /^(sponsored|paid partnership( with .+)?|ad)$/i;
/** Icon-font glyphs (e.g. a logo in place of a name). */
const PRIVATE_USE = /[-]/;
const ROW_SLACK_PX = 8;
const SPONSORED_GAP_PX = 120;
const REEL_CAPTION_GAP_PX = 200;
const BUTTONS_TO_CAPTION_PX = 300;
/** Labels under a reel's author that are not its caption. */
const REEL_CHROME = /^(translate with ai|see translation|made with edits|original by .+|sponsored|paid partnership.*|.*\bsearch\b.*)$/i;
/** A sound: "Dean Martin · Ain't That A Kick In The Head", "someone · Original audio". */
const AUDIO = /^[^·\n]{1,80} · [^·\n]{1,160}$/;
