import type { DonationPlatform } from './types';

export const PLATFORM_LABEL: Record<DonationPlatform, string> = {
  instagram: 'Instagram',
  x: 'X',
  youtube: 'YouTube',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  linkedin: 'LinkedIn',
  reddit: 'Reddit',
  truthsocial: 'Truth Social',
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
  'com.reddit.frontpage': 'reddit',
  'com.truthsocial.android.app': 'truthsocial',
  // iOS: the broadcast extension recognises the app from the screen's text (targets/broadcast).
  'ocr:x': 'x',
  'ocr:instagram': 'instagram',
};

/**
 * Platforms whose `authorHandle` is shown as is, without an "@": YouTube
 * channel cards, Facebook and LinkedIn give names; Reddit gives
 * "r/community" or "u/advertiser".
 */
export const NAME_ONLY_PLATFORMS: ReadonlySet<DonationPlatform> = new Set(['youtube', 'facebook', 'linkedin', 'reddit']);

/** Labels of the donor's own library (history, likes, saves); mirrors the native list. */
export const PRIVATE_LIBRARY_LABEL = /^(History|Watch history|Liked videos|Watch later|Your videos|Playlists|Saved|Bookmarks|Your activity|How you'll appear)$/;

/** A visible search box: the screen shows the donor's query or its results. */
export const SEARCH_BOX_ID = /^(search_query|search_edit_text|search_src_text|search_box)$/;

/** Window classes the native layer also blocks; checked again here. */
export const BLOCKED_SCREEN = /direct|message|inbox|chat|thread|stor(y|ies)|notification|settings|login|signup|password|compose|camera/i;
