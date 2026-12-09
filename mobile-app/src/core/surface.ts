import type { FeedSurface, Snapshot } from './types';

/**
 * Which feed a snapshot shows, from the selected tab (the service marks
 * selected views with `s: 1`). Snapshots from before that flag existed, or
 * screens without a tab bar, give undefined.
 *
 *  - Instagram: tab ids feed_tab (Home) and clips_tab (Reels).
 *  - YouTube: tabs labelled "Home", "Shorts", "Subscriptions". Cards under a
 *    video player (id watch_player) are its "Up next" list, whatever the tab.
 *  - X, Facebook, TikTok, LinkedIn, Reddit, Truth Social: the selected tab's
 *    label (LABELLED_TABS). Untested on real snapshots except for X.
 */
export function detectSurface(snapshot: Snapshot): FeedSurface | undefined {
  const nodes = snapshot.nodes;
  if (snapshot.app === 'com.instagram.android') {
    if (nodes.some((node) => node.s && node.id === 'feed_tab')) return 'home';
    if (nodes.some((node) => node.s && node.id === 'clips_tab')) return 'reels';
    return undefined;
  }
  if (snapshot.app === 'com.google.android.youtube') {
    if (nodes.some((node) => node.id === 'watch_player')) return 'up_next';
    // From 21.47 Home has its own top tabs (id tabs_bar_text_tab_view):
    // Home, Subs, Music, Live, Podcasts. "Subs" is the Subscriptions feed.
    const chip = nodes.find((node) => node.s && node.id === 'tabs_bar_text_tab_view');
    if (chip && /^subs(criptions)?$/i.test(chip.d ?? '')) return 'subscriptions';
    const tab = nodes.find((node) => node.s && !node.id && YOUTUBE_TABS[node.d ?? '']);
    return tab ? YOUTUBE_TABS[tab.d ?? ''] : undefined;
  }
  const tabs = LABELLED_TABS[snapshot.app];
  if (tabs) {
    // Tabs read "Home", "Home, tab 1 of 6" or "For You, selected". Checked in
    // order: TikTok's top tabs (For You, Following) before its bottom Home tab.
    const selected = nodes.filter((node) => node.s).map((node) => (node.d ?? node.t ?? '').trim());
    for (const [pattern, surface] of tabs) {
      if (selected.some((value) => pattern.test(value))) return surface;
    }
  }
  return undefined;
}

/** First match wins. Kept in step with FEED_TAB_LABELS in FeedAccessibilityService.kt. */
const LABELLED_TABS: Record<string, [RegExp, FeedSurface][]> = {
  'com.twitter.android': [
    [/^for you\b/i, 'for_you'],
    [/^following\b/i, 'following'],
  ],
  'com.facebook.katana': [
    [/^reels\b/i, 'reels'],
    [/^(video|watch)\b/i, 'video'],
    [/^home\b/i, 'home'],
  ],
  'com.zhiliaoapp.musically': [
    [/^for you\b/i, 'for_you'],
    [/^following\b/i, 'following'],
  ],
  'com.linkedin.android': [
    [/^video\b/i, 'video'],
    [/^home\b/i, 'home'],
  ],
  'com.reddit.frontpage': [
    [/^popular\b/i, 'popular'],
    [/^home\b/i, 'home'],
  ],
  'com.truthsocial.android.app': [
    [/^for you\b/i, 'for_you'],
    [/^following\b/i, 'following'],
    [/^(home|feed)\b/i, 'home'],
  ],
};
LABELLED_TABS['com.ss.android.ugc.trill'] = LABELLED_TABS['com.zhiliaoapp.musically'];

const YOUTUBE_TABS: Record<string, FeedSurface> = {
  Home: 'home',
  Shorts: 'shorts',
  Subscriptions: 'subscriptions',
};

export const SURFACE_LABEL: Record<FeedSurface, string> = {
  home: 'Home feed',
  reels: 'Reels',
  shorts: 'Shorts',
  subscriptions: 'Subscriptions',
  up_next: 'Up next',
  for_you: 'For you',
  following: 'Following',
  video: 'Video',
  popular: 'Popular',
};
