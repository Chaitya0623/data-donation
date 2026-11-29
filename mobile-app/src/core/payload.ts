import type { DonationPlatform, Sighting } from './types';

/**
 * The only shape a sighting has when it leaves the device. Built from named
 * fields: never timesSeen, dwell, the donor's own actions or raw snapshots.
 */
export type SightingUploadItem = {
  itemId: string;
  platform: DonationPlatform;
  authorHandle: string;
  /** As reported by Arbiter's platform collectors, never guessed on device. */
  authorIsPrivate: false;
  authorName?: string;
  text?: string;
  isSponsored: boolean;
  /** When the feed showed it, rounded down to the minute. */
  seenAt: string;
};

/** Author status as Arbiter reports it: null means unknown. */
export type AuthorStatus = { authorIsPrivate: boolean | null };

export const MAX_TEXT_CHARS = 5_000;

export function authorKey(platform: DonationPlatform, handle: string): string {
  return `${platform}:${handle.toLowerCase()}`;
}

/**
 * The written rule, mirrored from the extension's upload gate: an item leaves
 * only if its author is reported public (exactly `false`). Unknown is private.
 */
export function isEligible(sighting: Sighting, author: AuthorStatus | undefined): boolean {
  return sighting.status === 'local' && author?.authorIsPrivate === false;
}

export function toUploadItem(sighting: Sighting): SightingUploadItem {
  const item: SightingUploadItem = {
    itemId: sighting.key,
    platform: sighting.platform,
    authorHandle: sighting.authorHandle,
    authorIsPrivate: false,
    isSponsored: sighting.isSponsored,
    seenAt: new Date(Math.floor(sighting.firstSeenAt / 60_000) * 60_000).toISOString(),
  };
  if (sighting.authorName) item.authorName = sighting.authorName;
  if (sighting.text) item.text = sighting.text.slice(0, MAX_TEXT_CHARS);
  return item;
}

export function chunk<T>(values: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < values.length; index += size) {
    chunks.push(values.slice(index, index + size));
  }
  return chunks;
}
