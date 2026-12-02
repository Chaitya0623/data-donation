import { mergeMetadata } from './metadata.ts';
import type { ParsedPost, Sighting } from './types';

export const MAX_SIGHTINGS = 5_000;

/** Stable local key: platform + author + start of text. */
export function sightingKey(post: ParsedPost): string {
  const text = (post.text ?? '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 80);
  return `${post.platform}:${post.authorHandle.toLowerCase()}:${text}`;
}

/**
 * Merges freshly parsed posts into the stored sightings. A post seen again
 * updates its last-seen time; a longer reading of its text replaces a
 * truncated one only while it has not been sent.
 */
export function mergeSightings(existing: Sighting[], fresh: ParsedPost[]): Sighting[] {
  const byKey = new Map(existing.map((sighting) => [sighting.key, sighting]));

  for (const post of fresh) {
    const key = sightingKey(post);
    const prefix = findTruncatedMatch(byKey, post);
    const companion = byKey.has(key) || prefix ? undefined : findCompanion(byKey, post);
    if (companion && !companion.text && post.text) {
      // The caption of a post first read by its header alone: same post.
      byKey.delete(companion.key);
      byKey.set(key, {
        ...mergeMetadata(companion, post),
        key,
        text: post.text,
        authorName: companion.authorName ?? post.authorName,
        isSponsored: companion.isSponsored || post.isSponsored,
        firstSeenAt: Math.min(companion.firstSeenAt, post.seenAt),
        lastSeenAt: Math.max(companion.lastSeenAt, post.seenAt),
        timesSeen: companion.timesSeen + 1,
      });
      continue;
    }
    const current = byKey.get(key) ?? prefix ?? companion;
    if (current) {
      const updated: Sighting = {
        ...mergeMetadata(current, post),
        lastSeenAt: Math.max(current.lastSeenAt, post.seenAt),
        firstSeenAt: Math.min(current.firstSeenAt, post.seenAt),
        timesSeen: current.timesSeen + 1,
        isSponsored: current.isSponsored || post.isSponsored,
        authorName: current.authorName ?? post.authorName,
      };
      if (current.status === 'local' && (post.text?.length ?? 0) > (current.text?.length ?? 0)) {
        updated.text = post.text;
      }
      byKey.set(current.key, updated);
    } else {
      byKey.set(key, {
        ...post,
        key,
        firstSeenAt: post.seenAt,
        lastSeenAt: post.seenAt,
        timesSeen: 1,
        status: 'local',
      });
    }
  }

  const merged = [...byKey.values()].sort((a, b) => b.lastSeenAt - a.lastSeenAt);
  return merged.slice(0, MAX_SIGHTINGS);
}

/** How far apart a post's header and its caption can be read. */
const COMPANION_WINDOW_MS = 5 * 60_000;

/**
 * Some apps show a post's author and its text a screen apart (Instagram's
 * header and caption), so a snapshot can hold either half. A half without
 * text joins a recent sighting of the same author; a caption fills in a
 * recent text-less sighting. Only sightings still on the device are joined.
 */
function findCompanion(byKey: Map<string, Sighting>, post: ParsedPost): Sighting | undefined {
  let best: Sighting | undefined;
  for (const sighting of byKey.values()) {
    if (sighting.status !== 'local' || sighting.platform !== post.platform) continue;
    if (sighting.authorHandle.toLowerCase() !== post.authorHandle.toLowerCase()) continue;
    if (Math.abs(sighting.lastSeenAt - post.seenAt) > COMPANION_WINDOW_MS) continue;
    if (post.text ? sighting.text : false) continue; // two captions: two posts
    if (!best || sighting.lastSeenAt > best.lastSeenAt) best = sighting;
  }
  return best;
}

/** The same post read while its caption was still collapsed ("… more"). */
function findTruncatedMatch(byKey: Map<string, Sighting>, post: ParsedPost): Sighting | undefined {
  const text = normalise(post.text);
  if (text.length < 20) return undefined;
  for (const sighting of byKey.values()) {
    if (sighting.platform !== post.platform) continue;
    if (sighting.authorHandle.toLowerCase() !== post.authorHandle.toLowerCase()) continue;
    const other = normalise(sighting.text);
    if (other.length < 20) continue;
    const shorter = other.length < text.length ? other : text;
    const longer = other.length < text.length ? text : other;
    if (longer.startsWith(shorter.replace(/(…|\.\.\.)?\s*(more)?$/, '').trim())) return sighting;
  }
  return undefined;
}

function normalise(text: string | undefined): string {
  return (text ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
}
