/** Platforms the feed observer reads. Keep in sync with the native package list. */
export type DonationPlatform = 'instagram' | 'x' | 'youtube';

/** One on-screen element as written by FeedAccessibilityService. */
export type SnapshotNode = {
  /** Visible text. */
  t?: string;
  /** Accessibility content description (what TalkBack reads). */
  d?: string;
  /** View resource id without the package prefix, e.g. "row_feed_photo_profile_name". */
  id?: string;
  /** Bounds in screen pixels: left, top, right, bottom. */
  b: [number, number, number, number];
};

/** One raw screen read. Never leaves the device. */
export type Snapshot = {
  v: 1;
  app: string;
  at: number;
  screen: string;
  nodes: SnapshotNode[];
};

/** A post recognised in one snapshot. */
export type ParsedPost = {
  platform: DonationPlatform;
  authorHandle: string;
  authorName?: string;
  text?: string;
  isSponsored: boolean;
  seenAt: number;
};

export type SightingStatus =
  | 'local' // on device, not yet sent
  | 'excluded' // the donor switched it off
  | 'not_public' // Arbiter could not confirm a public author; stays on device
  | 'uploaded'
  | 'rejected';

/**
 * A post the donor's feed showed, merged across snapshots. Only the fields
 * named in the upload payload ever leave the device (see core/payload.ts).
 */
export type Sighting = ParsedPost & {
  key: string;
  firstSeenAt: number;
  lastSeenAt: number;
  /** Local only: how many snapshots showed it. Never uploaded. */
  timesSeen: number;
  status: SightingStatus;
  rejectedReason?: string;
};
