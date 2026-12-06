import type { FeedSurface, Snapshot } from './types';

/**
 * Which feed a snapshot shows, from the selected tab (the service marks
 * selected views with `s: 1`). Snapshots from before that flag existed, or
 * screens without a tab bar, give undefined.
 *
 *  - Instagram: tab ids feed_tab (Home) and clips_tab (Reels).
 *  - YouTube: tabs labelled "Home", "Shorts", "Subscriptions". Cards under a
 *    video player (id watch_player) are its "Up next" list, whatever the tab.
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
    const tab = nodes.find((node) => node.s && !node.id && YOUTUBE_TABS[node.d ?? '']);
    return tab ? YOUTUBE_TABS[tab.d ?? ''] : undefined;
  }
  return undefined;
}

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
};
