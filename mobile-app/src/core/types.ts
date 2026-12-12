/** Platforms the feed observer reads. Keep in sync with the native package list. */
export type DonationPlatform = 'instagram' | 'x' | 'youtube' | 'facebook' | 'tiktok' | 'linkedin' | 'reddit' | 'truthsocial';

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
  /** 1 when the view is selected (e.g. the current tab). */
  s?: 1;
  /** Targets of web links in the text (Android link spans), when the app exposes them. */
  u?: string[];
};

/** One raw screen read. Never leaves the device. */
export type Snapshot = {
  v: 1;
  app: string;
  at: number;
  screen: string;
  /** Screen size in pixels; written by the iOS broadcast extension, whose nodes are text lines. */
  size?: [number, number];
  nodes: SnapshotNode[];
};

/** Where in the app the feed showed a post. */
export type FeedSurface =
  | 'home'
  | 'reels'
  | 'shorts'
  | 'subscriptions'
  | 'up_next'
  | 'for_you'
  /** Posts from accounts the donor follows. Never sent: it reveals whom they follow. */
  | 'following'
  /** Facebook's and LinkedIn's Video tabs. */
  | 'video'
  /** Reddit's Popular feed. */
  | 'popular';

export type PostKind = 'photo' | 'video' | 'carousel' | 'reel' | 'short' | 'live' | 'post';

/** Public counts the app shows on the post (not the donor's own actions). */
export type PostMetrics = {
  likes?: number;
  comments?: number;
  reposts?: number;
  shares?: number;
  saves?: number;
  views?: number;
  /** Live streams: people watching now. */
  watching?: number;
};

/** A post recognised in one snapshot. */
export type ParsedPost = {
  platform: DonationPlatform;
  authorHandle: string;
  authorName?: string;
  text?: string;
  isSponsored: boolean;
  seenAt: number;

  // Metadata, when the app shows it.
  /** Which feed showed it: Home, Reels, Shorts, Subscriptions, or the "Up next" list under a video. */
  surface?: FeedSurface;
  kind?: PostKind;
  /** Approximate posting time, worked out from postedLabel and seenAt. */
  postedAt?: number;
  /** The post age as shown: "9 hours ago", "November 24". */
  postedLabel?: string;
  /**
   * Shown by the algorithm from an account the donor does not follow
   * ("Suggested Reel by ..."). Local only: sending it would reveal whom the
   * donor follows.
   */
  suggested?: boolean;
  /** Place tagged on the post. */
  location?: string;
  /** Sound or song on a reel or video. */
  audio?: string;
  /** Co-authors of a collaboration post (handles or channel names). */
  collaborators?: string[];
  /** The platform's verified badge on the author. */
  verified?: boolean;
  durationSec?: number;
  metrics?: PostMetrics;
  /**
   * Web links in the post's text (a shared article or site). Not the post's
   * own address: the apps do not expose it. Local only until Arbiter accepts it.
   */
  links?: string[];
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
