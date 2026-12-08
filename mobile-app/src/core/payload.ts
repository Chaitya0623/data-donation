import type { DonationPlatform, FeedSurface, PostKind, PostMetrics, Sighting } from './types';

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

  // Public metadata of the post, when the app showed it.
  /** Which feed showed it. Subscriptions and Following are never sent (they reveal whom the donor follows). */
  surface?: Exclude<FeedSurface, 'subscriptions' | 'following'>;
  kind?: PostKind;
  /** Approximate posting time (from "9 hours ago"), rounded down to the hour. */
  postedAt?: string;
  /** The post age exactly as the app showed it, so Arbiter can redo the maths. */
  postedLabel?: string;
  location?: string;
  audio?: string;
  collaborators?: string[];
  verified?: boolean;
  durationSec?: number;
  /** Public counts as last seen on the post. */
  metrics?: PostMetrics;
  // Never sent: `suggested` and the Subscriptions and Following surfaces (all
  // reveal whom the donor follows), timesSeen, lastSeenAt.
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
  if (sighting.surface && sighting.surface !== 'subscriptions' && sighting.surface !== 'following') {
    item.surface = sighting.surface;
  }
  if (sighting.kind) item.kind = sighting.kind;
  if (sighting.postedAt !== undefined) {
    item.postedAt = new Date(Math.floor(sighting.postedAt / 3_600_000) * 3_600_000).toISOString();
  }
  if (sighting.postedLabel) item.postedLabel = sighting.postedLabel;
  if (sighting.location) item.location = sighting.location.slice(0, 200);
  if (sighting.audio) item.audio = sighting.audio.slice(0, 300);
  if (sighting.collaborators?.length) item.collaborators = sighting.collaborators.slice(0, 10);
  if (sighting.verified) item.verified = true;
  if (sighting.durationSec !== undefined) item.durationSec = sighting.durationSec;
  if (sighting.metrics && Object.keys(sighting.metrics).length) item.metrics = { ...sighting.metrics };
  return item;
}

export function chunk<T>(values: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < values.length; index += size) {
    chunks.push(values.slice(index, index + size));
  }
  return chunks;
}
