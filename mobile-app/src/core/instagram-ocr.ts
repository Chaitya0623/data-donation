import { compactMetrics, parseCount, parsePostedAt, POSTED_AGO } from './metadata.ts';
import { isCountRow, rowsOf, screenHeight, screenWidth, type Row } from './ocr.ts';
import type { ParsedPost, Snapshot } from './types';

/**
 * Instagram on iOS, from on-screen text recognition. FIRST DRAFT: written
 * from Instagram's layout, not yet checked against real iPhone screens.
 *
 * A feed post reads, as rows of text:
 *   "natgeo" or "natgeo • Follow"           the header
 *   "Sponsored", "Suggested for you", a place or a song (optional)
 *   — the photo or video: no text —
 *   counts beside the icons: "1,234  56  12"  or "1,234 likes" / "Liked by …"
 *   "natgeo A view of the reef… more"       the caption, starting with the handle
 *   "View all 56 comments"
 *   "2 hours ago"
 *
 * A header and its caption are often a screen apart; mergeSightings joins
 * them, as on Android. "Liked by NAME" names the donor's connections: only
 * the count is kept, never the name.
 */
export function parseInstagramOcr(snapshot: Snapshot): ParsedPost[] {
  const rows = rowsOf(snapshot.nodes);
  const width = screenWidth(snapshot);
  const gap = screenHeight(snapshot) * 0.12;
  const posts: ParsedPost[] = [];
  let open: ParsedPost | undefined;

  rows.forEach((row, index) => {
    const handle = headerOf(row, rows[index + 1], rows[index + 2], gap);
    if (handle) {
      const secondary = rows[index + 1]?.text ?? '';
      open = {
        platform: 'instagram',
        authorHandle: handle,
        isSponsored: secondary === 'Sponsored',
        suggested: secondary === 'Suggested for you' || undefined,
        seenAt: snapshot.at,
      };
      posts.push(open);
      return;
    }

    const caption = CAPTION.exec(row.text);
    if (caption && (!open || open.text || caption[1] !== open.authorHandle) && looksLikeCaptionStart(rows, index)) {
      // A caption whose header scrolled away: a post of its own (joined later).
      open = { platform: 'instagram', authorHandle: caption[1], isSponsored: false, seenAt: snapshot.at };
      posts.push(open);
    }
    if (!open) return;

    if (caption && caption[1] === open.authorHandle && !open.text) {
      open.text = captionText(caption[2], rows.slice(index + 1));
      return;
    }
    const likes = LIKES.exec(row.text);
    if (likes) open.metrics = compactMetrics({ ...open.metrics, likes: parseCount(likes[1] ?? likes[2]) });
    const comments = COMMENTS.exec(row.text);
    if (comments) open.metrics = compactMetrics({ ...open.metrics, comments: parseCount(comments[1]) });
    if (isCountRow(row) && row.nodes[0].b[0] < width * 0.3) {
      const [first, second] = row.nodes.map((node) => parseCount(node.t!.trim()));
      open.metrics = compactMetrics({ ...open.metrics, likes: first, comments: second });
    }
    if (!open.postedLabel && POSTED_AGO.test(row.text) && row.text.length <= 24) {
      open.postedLabel = row.text;
      open.postedAt = parsePostedAt(row.text, snapshot.at);
    }
  });
  return posts;
}

/** A handle alone on its row, then (after an optional secondary line) the media: a tall gap with no text. */
function headerOf(row: Row, next: Row | undefined, after: Row | undefined, gap: number): string | undefined {
  const match = HEADER.exec(row.text);
  if (!match) return undefined;
  const secondary = next && next.top - row.bottom < 40 && !CAPTION.test(next.text) ? next : undefined;
  const below = secondary ? after : next;
  const last = secondary ?? row;
  if (below && below.top - last.bottom < gap) return undefined;
  return match[1];
}

/** A caption row comes after the counts or the "Liked by" row. */
function looksLikeCaptionStart(rows: Row[], index: number): boolean {
  const previous = rows[index - 1];
  return !!previous && (LIKES.test(previous.text) || isCountRow(previous) || /^Liked by /.test(previous.text));
}

function captionText(first: string, rest: Row[]): string {
  const lines = [first];
  for (const row of rest) {
    if (COMMENTS.test(row.text) || POSTED_AGO.test(row.text) || HEADER.test(row.text) || isCountRow(row)) break;
    lines.push(row.text);
  }
  return lines.join('\n').replace(/\s*(…|\.\.\.)\s*more$/i, '').trim();
}

const HEADER = /^([a-z0-9._]{2,30})(?:\s*[•·]?\s*Follow)?$/;
const CAPTION = /^([a-z0-9._]{2,30}) (.{3,})$/;
const LIKES = /^([\d,.]+[KM]?) likes$|^Liked by .+ and ([\d,.]+[KM]?) others$/;
const COMMENTS = /^View all ([\d,.]+[KM]?) comments?$/;
