import type { DonationPlatform } from './types';

/** Bump the version whenever the text changes; donors must accept again. */
export const NOTICE_VERSION = '2026-11-29.1';

export const DONATED_PLATFORMS: DonationPlatform[] = ['instagram', 'x'];

export const NOTICE_TEXT = `When you tap Donate, this app sends Arbiter the posts it noted in your Instagram and X feeds, for research into what social media feeds show people.

Before anything is sent, Arbiter checks each post's author with its own data. Only posts from accounts the platform reports as public are sent. Posts from private or unknown accounts stay on this phone. To run that check, the app sends Arbiter the account names of the posts' authors; Arbiter does not store them.

For each public post it sends the author's name and handle, the post's text, whether it was an ad, and the minute it appeared in your feed. It never sends screenshots, messages, stories, notifications, anything you typed, your likes or follows, or how long you looked at a post.

You choose when to donate, you can switch off any post before donating, and you can withdraw everything you donated at any time.`;
