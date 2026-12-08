import { compactMetrics, parsePostedAt, SHORT_AGO } from './metadata.ts';
import { countOf, inReadingOrder, label, labels } from './nodes.ts';
import type { ParsedPost, PostKind, Snapshot, SnapshotNode } from './types';

/**
 * TikTok (com.zhiliaoapp.musically, com.ss.android.ugc.trill) parser. FIRST
 * DRAFT: written from the labels TikTok's Android app gives screen readers,
 * not yet checked against real snapshots. Tune it with captures before
 * trusting the numbers, and add each real layout as a fixture in
 * test/tiktok.test.ts.
 *
 * The For You and Following feeds show one video per screen:
 *   the author ("@handle", or a profile button "handle's profile")
 *   the caption, with hashtags
 *   the sound ("Sound: original sound - handle", "♬ Song - Artist")
 *   the post age ("2d ago", "· 3-14")
 *   side buttons whose descriptions carry the counts:
 *     "Like video. 12.3K likes", "Read or add comments. 456 comments",
 *     "Add to Favorites. 1,234", "Share video. 789 shares"
 *   "Sponsored" or "Ad" on ads, "LIVE" on live streams.
 *
 * A screen with more than one author (a feed grid, a profile) gives nothing:
 * the counts could not be told apart.
 */
export function parseTikTok(snapshot: Snapshot): ParsedPost[] {
  const nodes = inReadingOrder(snapshot.nodes);
  const all = nodes.flatMap(labels);

  const authors = new Set(nodes.map(authorOf).filter((value): value is string => !!value));
  if (authors.size !== 1) return [];
  const [handle] = authors;

  const audio = all.map(soundOf).find(Boolean);
  const age = all.map(ageOf).find(Boolean);
  return [
    {
      platform: 'tiktok',
      authorHandle: handle,
      text: pickText(nodes, handle),
      isSponsored: all.some((value) => SPONSORED.test(value)),
      seenAt: snapshot.at,
      kind: kindOf(all),
      audio,
      postedLabel: age,
      postedAt: age ? parsePostedAt(age.replace(/\s+ago$/i, ''), snapshot.at) : undefined,
      verified: all.some((value) => /^verified( account)?$/i.test(value)) || undefined,
      metrics: compactMetrics({
        likes: countOf(all, /likes?/),
        comments: countOf(all, /comments?/),
        shares: countOf(all, /shares?/),
        saves: countOf(all, /favorites?|saves?|bookmarks?/) ?? favoritesCount(all),
        views: countOf(all, /views?|plays?/),
      }),
    },
  ];
}

function authorOf(node: SnapshotNode): string | undefined {
  for (const value of labels(node)) {
    const at = /^@([A-Za-z0-9._]{2,24})$/.exec(value);
    if (at) return at[1];
    const profile = /^(?:go to )?([A-Za-z0-9._]{2,24})(?:'s|’s)? profile$/i.exec(value);
    if (profile) return profile[1];
  }
  return undefined;
}

function soundOf(value: string): string | undefined {
  const match = /^(?:sound|music|original sound)\s*[:·-]\s*(.+)$/i.exec(value) ?? /^♬\s*(.+)$/.exec(value);
  return match?.[1].trim() || undefined;
}

/** "2d ago", "· 3h", "· 3-14" → "2d", "3h"; dates like "3-14" are left out. */
function ageOf(value: string): string | undefined {
  const text = value.replace(/^·\s*/, '').replace(/\s+ago$/i, '').trim();
  return SHORT_AGO.test(text.toLowerCase()) ? text : undefined;
}

/** "Add to Favorites. 1,234": the count follows the action. */
function favoritesCount(values: string[]): number | undefined {
  for (const value of values) {
    const match = /^add to favorites\.?\s*([\d.,]+\s?[KMB]?)$/i.exec(value);
    if (match) return countOf([`${match[1]} saves`], /saves/);
  }
  return undefined;
}

function pickText(nodes: SnapshotNode[], handle: string): string | undefined {
  const text = nodes
    .map(label)
    .filter(
      (value) =>
        value.length >= 3 &&
        value.replace(/^@/, '') !== handle &&
        !CHROME.test(value) &&
        !SPONSORED.test(value) &&
        !soundOf(value) &&
        !ageOf(value) &&
        !/\d\s?[KMB]?\s+(likes?|comments?|shares?|views?)\b/i.test(value) &&
        !/profile$/i.test(value) &&
        !/^(follow|following|message)\b/i.test(value),
    )
    .sort((a, b) => b.length - a.length)[0];
  return text?.replace(/\s*(?:…|\.\.\.)\s*more$/i, '').trim() || undefined;
}

function kindOf(values: string[]): PostKind {
  if (values.some((value) => /^live$/i.test(value))) return 'live';
  if (values.some((value) => /^photo(s| mode)?$/i.test(value))) return 'photo';
  return 'video';
}

const SPONSORED = /^(sponsored|ad|promoted|paid partnership)$/i;
const CHROME =
  /^(for you|following|friends|explore|live|stem|shop|home|inbox|profile|discover|create|search|follow|like|share|comment|comments|favorites|add to favorites|more|see more|see translation|sound|music|original sound|verified( account)?|\d[\d.,]*\s?[KMB]?)$/i;
