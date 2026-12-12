import { compactMetrics, parseCount, parsePostedAt } from './metadata.ts';
import { isCountRow, rowsOf, screenWidth, type Row } from './ocr.ts';
import type { ParsedPost, Snapshot } from './types';

/**
 * X on iOS, from on-screen text recognition. FIRST DRAFT: written from X's
 * layout, not yet checked against real iPhone screens.
 *
 * A post reads, as rows of text:
 *   "Jane Doe @janedoe · 2h"        (the badge is an icon: not read)
 *   the text, one row per line
 *   "Show more", "Translate post"   (skipped)
 *   a quoted post: its own "Name @handle · 5h" header and text
 *   the counts under the icons: "12  34  1.2K  56K" (reply, repost, like, views)
 * An ad has "Ad" where the age would be, or on a row of its own.
 *
 * The counts row is read by position, since the icons are not text: a count
 * belongs to the icon on its left. A missing count (zero) is left out. A
 * header with no counts row since the previous header is a quoted post and
 * belongs to that post.
 */
export function parseXOcr(snapshot: Snapshot): ParsedPost[] {
  const rows = rowsOf(snapshot.nodes);
  const width = screenWidth(snapshot);
  const headers = rows.map((row, index) => ({ index, header: headerOf(row.text) })).filter((entry) => entry.header);

  // A header is a quote if no counts row sits between it and the previous header.
  const mains = headers.filter(
    ({ index }, position) =>
      position === 0 || rows.slice(headers[position - 1].index + 1, index).some(isCountRow),
  );

  return mains.map(({ index, header }, position) => {
    const end = mains[position + 1]?.index ?? rows.length;
    const block = rows.slice(index + 1, end);
    const counts = block.find(isCountRow);
    return {
      platform: 'x',
      authorHandle: header!.handle,
      authorName: header!.name || undefined,
      text: textOf(block),
      isSponsored: header!.ad || block.slice(0, 2).some((row) => /^(Ad|Promoted)$/i.test(row.text)),
      seenAt: snapshot.at,
      postedLabel: header!.age,
      postedAt: header!.age ? parsePostedAt(header!.age, snapshot.at) : undefined,
      metrics: counts ? metricsOf(counts, width) : undefined,
    } satisfies ParsedPost;
  });
}

type Header = { name: string; handle: string; age?: string; ad: boolean };

function headerOf(text: string): Header | undefined {
  const match = HEADER.exec(text);
  if (!match) return undefined;
  const [, name, handle, tail] = match;
  const age = AGE.exec(tail)?.[1];
  const ad = /(^|\s)Ad$/.test(tail.trim());
  if (!age && !ad) return undefined;
  return { name: name.replace(/[^\p{L}\p{N}\s.'’&_-]+$/u, '').trim(), handle, age, ad };
}

/** The post's own text: up to a quoted post, the counts, or the end. */
function textOf(block: Row[]): string | undefined {
  const lines: string[] = [];
  for (const row of block) {
    if (isCountRow(row) || headerOf(row.text)) break;
    if (SKIP.test(row.text)) continue;
    lines.push(row.text);
  }
  // A quoted post's name may sit on its own row just above its handle.
  return lines.join('\n').trim() || undefined;
}

/** Counts by position: reply, repost, like, views from left to right. */
function metricsOf(row: Row, width: number): ParsedPost['metrics'] {
  const metrics: Record<string, number | undefined> = {};
  for (const node of row.nodes) {
    const share = node.b[0] / width;
    const key = share < 0.32 ? 'comments' : share < 0.53 ? 'reposts' : share < 0.74 ? 'likes' : share < 0.92 ? 'views' : undefined;
    if (key && metrics[key] === undefined) metrics[key] = parseCount(node.t!.trim());
  }
  return compactMetrics(metrics);
}

/** "Jane Doe @janedoe · 2h", "Acme @acme Ad", "@janedoe · Dec 3" */
const HEADER = /^(.*?)\s*@([A-Za-z0-9_]{1,15})\b(.*)$/;
const AGE = /^\s*[·•]\s*(\d{1,2}[smhd]|[A-Z][a-z]{2} \d{1,2}(?:, \d{4})?)\b/;
const SKIP = /^(Show more|Translate post|Show this thread|Show translation|Pinned|Who to follow|Show replies)$/i;
