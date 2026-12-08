import type { DonationPlatform } from './types';

/**
 * Per-app hints for recognising feed posts in an accessibility snapshot.
 *
 * These are STARTING GUESSES. The apps do not document their view ids or
 * content descriptions, and both change between releases. Tune these against
 * real snapshots from the Developer screen before trusting any numbers, and
 * add each new layout as a fixture in test/parse.test.ts.
 */
export type PlatformHints = {
  platform: DonationPlatform;
  /** View ids that hold the post author's handle. */
  authorIds: RegExp;
  /** View ids that hold the post caption or body. */
  textIds: RegExp;
  /** A valid handle on this platform (without "@"). */
  handle: RegExp;
  /** Labels that mark a post as an ad. */
  sponsored: RegExp;
  /** UI chrome that is never post text. */
  chrome: RegExp;
  /**
   * Some apps expose a whole post as one content description on the row
   * container. Returns the handle when the label looks like such a row.
   */
  rowHandle?: (label: string) => string | null;
};

const COMMON_CHROME =
  /^(like|liked|reply|replies|repost|reposts|share|save|saved|comment|comments|more|more options|follow|following|views?|bookmark|send|translate|show more|show this thread|\d[\d,.]*\s*[kmb]?)$/i;

/** X's buttons and labels that sit inside a post but are not its text (seen on a phone, 2026-12-08). */
const X_CHROME =
  /^(like|liked|reply|replies|repost|reposts|share|save|saved|comment|comments|more|more options|follow|following|views?|bookmark|send|translate|show more|show this thread|\d[\d,.]*\s*[kmb]?|explain this post with grok|post options|show original|translated from .+|parody account|from x\.com|impressions|quote|gif|video|image|unmute|play)$/i;

export const PLATFORM_LABEL: Record<DonationPlatform, string> = {
  instagram: 'Instagram',
  x: 'X',
  youtube: 'YouTube',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  linkedin: 'LinkedIn',
};

/** Keep in sync with PLATFORM_PACKAGES in FeedAccessibilityService.kt. */
export const PLATFORM_BY_PACKAGE: Record<string, DonationPlatform> = {
  'com.instagram.android': 'instagram',
  'com.twitter.android': 'x',
  'com.google.android.youtube': 'youtube',
  'com.facebook.katana': 'facebook',
  // TikTok ships under two package names (global, and parts of Asia).
  'com.zhiliaoapp.musically': 'tiktok',
  'com.ss.android.ugc.trill': 'tiktok',
  'com.linkedin.android': 'linkedin',
};

/**
 * Platforms whose apps show the author's name, not a handle: YouTube channel
 * cards, Facebook and LinkedIn. Their `authorHandle` holds that name, so it
 * is shown without an "@".
 */
export const NAME_ONLY_PLATFORMS: ReadonlySet<DonationPlatform> = new Set(['youtube', 'facebook', 'linkedin']);

/** Hints for the generic parser (src/core/parse.ts). Platforms with their own parser are not listed. */
export const HINTS = {
  youtube: {
    platform: 'youtube',
    // Unused: YouTube has its own parser (src/core/youtube.ts) because its
    // feed content is in content descriptions, not id-tagged text views.
    authorIds: /^$/,
    textIds: /^$/,
    handle: /^.{1,100}$/,
    sponsored: /^(sponsored|ad)$/i,
    chrome: COMMON_CHROME,
  },
  instagram: {
    platform: 'instagram',
    authorIds: /^(row_feed_photo_profile_name|clips_author_username|row_feed_profile_header_name)$/,
    textIds: /^(row_feed_comment_textview_layout|clips_caption_component|row_feed_caption)$/,
    handle: /^[a-z0-9._]{1,30}$/,
    sponsored: /^(sponsored|paid partnership( with .+)?|ad)$/i,
    chrome: COMMON_CHROME,
  },
  x: {
    platform: 'x',
    // The handle view, not the display name (tweet_profile_name).
    authorIds: /^(screenname_item|tweet_screen_name)$/,
    textIds: /^(tweet_content_text|tweet_text)$/,
    handle: /^[A-Za-z0-9_]{1,15}$/,
    sponsored: /^(ad|promoted)$/i,
    chrome: X_CHROME,
    rowHandle: (label) => {
      // A tweet row's description reads roughly
      // "Name @handle Verified · 2h <text> 12 replies 30 reposts ...".
      if (label.length < 30) return null;
      const match = /(?:^|\s)@([A-Za-z0-9_]{1,15})\b/.exec(label);
      return match ? match[1] : null;
    },
  },
} satisfies Partial<Record<DonationPlatform, PlatformHints>>;

/** Labels of the donor's own library (history, likes, saves); mirrors the native list. */
export const PRIVATE_LIBRARY_LABEL = /^(History|Watch history|Liked videos|Watch later|Your videos|Playlists|Saved|Bookmarks|Your activity|How you'll appear)$/;

/** A visible search box: the screen shows the donor's query or its results. */
export const SEARCH_BOX_ID = /^(search_query|search_edit_text|search_src_text|search_box)$/;

/** Window classes the native layer also blocks; checked again here. */
export const BLOCKED_SCREEN = /direct|message|inbox|chat|thread|stor(y|ies)|notification|settings|login|signup|password|compose|camera/i;
