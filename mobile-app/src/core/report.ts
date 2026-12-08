import { NAME_ONLY_PLATFORMS } from './platforms.ts';
import type { DonationPlatform, FeedSurface, PostKind, Sighting } from './types';

/**
 * "What your feed showed you": a summary of the sightings on this phone. It is
 * computed on the phone and shown only to the donor; nothing here is sent.
 *
 * Pure function: no React Native imports, so it runs under `node --test`.
 */

export type ReportPeriod = 'day' | 'week' | 'all';

export type RankedAccount = {
  platform: DonationPlatform;
  handle: string;
  name?: string;
  /** Distinct posts from this account in the period. */
  posts: number;
};

export type FeedReport = {
  period: ReportPeriod;
  /** Start of the period (ms), or the first sighting for "all". */
  since: number;
  posts: number;
  accounts: number;
  byPlatform: { platform: DonationPlatform; posts: number }[];
  bySurface: { surface: FeedSurface; posts: number }[];
  byKind: { kind: PostKind; posts: number }[];
  ads: { posts: number; advertisers: RankedAccount[] };
  /**
   * Instagram Home-feed posts whose header was read, so it is known whether
   * Instagram marked them "Suggested" (from accounts the donor does not follow).
   */
  recommended: { suggested: number; known: number };
  /** The accounts with the most posts, ads left out. */
  topAccounts: RankedAccount[];
  /** The post with the most views (YouTube) and the one with the most likes. */
  mostViewed?: Sighting;
  mostLiked?: Sighting;
  /** Median hours between posting and the feed showing it, where both are known. */
  medianAgeHours?: number;
};

const PERIOD_MS: Record<Exclude<ReportPeriod, 'all'>, number> = {
  day: 86_400_000,
  week: 7 * 86_400_000,
};

/** Fewer than this many posts with a known "Suggested" label is too few to quote a share. */
export const MIN_RECOMMENDED_SAMPLE = 5;

export function buildReport(sightings: Sighting[], period: ReportPeriod, now: number, top = 5): FeedReport {
  const since =
    period === 'all'
      ? Math.min(now, ...sightings.map((sighting) => sighting.firstSeenAt))
      : now - PERIOD_MS[period];
  // Seen at any point in the period counts, not only first seen in it.
  const inPeriod = sightings.filter((sighting) => sighting.lastSeenAt >= since);

  const organic = inPeriod.filter((sighting) => !sighting.isSponsored);
  const ads = inPeriod.filter((sighting) => sighting.isSponsored);
  const knownSuggested = inPeriod.filter(
    (sighting) => sighting.platform === 'instagram' && sighting.surface !== 'reels' && sighting.kind && !sighting.isSponsored,
  );

  const ages = inPeriod
    .filter((sighting) => sighting.postedAt !== undefined && sighting.postedAt <= sighting.firstSeenAt)
    .map((sighting) => (sighting.firstSeenAt - (sighting.postedAt as number)) / 3_600_000)
    .sort((a, b) => a - b);

  return {
    period,
    since,
    posts: inPeriod.length,
    accounts: new Set(inPeriod.map(accountKey)).size,
    byPlatform: countBy(inPeriod, (sighting) => sighting.platform).map(([platform, posts]) => ({ platform, posts })),
    bySurface: countBy(inPeriod, (sighting) => sighting.surface).map(([surface, posts]) => ({ surface, posts })),
    byKind: countBy(inPeriod, (sighting) => sighting.kind).map(([kind, posts]) => ({ kind, posts })),
    ads: { posts: ads.length, advertisers: rankAccounts(ads).slice(0, top) },
    recommended: {
      suggested: knownSuggested.filter((sighting) => sighting.suggested).length,
      known: knownSuggested.length,
    },
    topAccounts: rankAccounts(organic).slice(0, top),
    mostViewed: maxBy(inPeriod, (sighting) => sighting.metrics?.views ?? -1),
    mostLiked: maxBy(inPeriod, (sighting) => sighting.metrics?.likes ?? -1),
    medianAgeHours: ages.length ? median(ages) : undefined,
  };
}

/**
 * A plain-text summary the donor can choose to share. It names accounts the
 * donor's feed showed, so it is only ever shared by the donor's own tap.
 */
export function shareText(report: FeedReport): string {
  const when = report.period === 'day' ? 'today' : report.period === 'week' ? 'this week' : 'so far';
  const lines = [
    `What my feed showed me ${when}: ${report.posts} post${plural(report.posts)} from ${report.accounts} account${plural(report.accounts)}.`,
  ];
  const share = recommendedShare(report);
  if (share !== undefined) {
    lines.push(`${share}% of my Instagram Home feed came from accounts I don't follow.`);
  }
  if (report.ads.posts) lines.push(`${report.ads.posts} ad${plural(report.ads.posts)}.`);
  if (report.topAccounts.length) {
    lines.push(
      `Shown most: ${report.topAccounts
        .slice(0, 3)
        .map((account) => `${displayAccount(account)} (${account.posts})`)
        .join(', ')}.`,
    );
  }
  lines.push('Counted on my phone with the Social Data Collective app by Arbiter (in testing).');
  return lines.join('\n');
}

/** Percentage of known Instagram Home posts that were "Suggested", or undefined if too few. */
export function recommendedShare(report: FeedReport): number | undefined {
  const { suggested, known } = report.recommended;
  return known >= MIN_RECOMMENDED_SAMPLE ? Math.round((suggested / known) * 100) : undefined;
}

export function displayAccount(account: Pick<RankedAccount, 'platform' | 'handle' | 'name'>): string {
  // Instagram, X and TikTok handles get an "@"; YouTube, Facebook and LinkedIn give names.
  return NAME_ONLY_PLATFORMS.has(account.platform) ? account.name ?? account.handle : `@${account.handle}`;
}

function rankAccounts(sightings: Sighting[]): RankedAccount[] {
  const byAccount = new Map<string, RankedAccount>();
  for (const sighting of sightings) {
    const key = accountKey(sighting);
    const current = byAccount.get(key);
    if (current) {
      current.posts += 1;
      current.name ??= sighting.authorName;
    } else {
      byAccount.set(key, {
        platform: sighting.platform,
        handle: sighting.authorHandle,
        name: sighting.authorName,
        posts: 1,
      });
    }
  }
  return [...byAccount.values()].sort((a, b) => b.posts - a.posts || a.handle.localeCompare(b.handle));
}

function accountKey(sighting: Sighting): string {
  return `${sighting.platform}:${sighting.authorHandle.toLowerCase()}`;
}

function countBy<K extends string>(sightings: Sighting[], key: (sighting: Sighting) => K | undefined): [K, number][] {
  const counts = new Map<K, number>();
  for (const sighting of sightings) {
    const value = key(sighting);
    if (value !== undefined) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

function maxBy(sightings: Sighting[], score: (sighting: Sighting) => number): Sighting | undefined {
  let best: Sighting | undefined;
  for (const sighting of sightings) {
    if (score(sighting) >= 0 && (!best || score(sighting) > score(best))) best = sighting;
  }
  return best;
}

function median(sorted: number[]): number {
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function plural(count: number): string {
  return count === 1 ? '' : 's';
}
