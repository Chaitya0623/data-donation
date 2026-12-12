import { mergeLinks } from './links.ts';
import type { ParsedPost, PostMetrics } from './types';

/**
 * Helpers for the metadata the apps show next to a post: counts ("566K",
 * "1.2 million", "26,683"), durations ("10 minutes, 28 seconds") and post
 * ages ("9 hours ago", "November 24"). English labels only for now.
 */

const SCALE: Record<string, number> = {
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  million: 1e6,
  b: 1e9,
  billion: 1e9,
};

/** "566K" → 566000, "1.2 million" → 1200000, "26,683" → 26683, "no" → 0. */
export function parseCount(value: string | undefined): number | undefined {
  const text = (value ?? '').trim().toLowerCase();
  if (text === 'no') return 0;
  const match = /^([\d.,]+)\s*(k|m|b|thousand|million|billion)?$/.exec(text);
  if (!match) return undefined;
  const scale = match[2] ? SCALE[match[2]] : 1;
  // "26,683" uses commas as thousands separators; "1.2K" a decimal point.
  const number = Number(match[1].replace(/,/g, ''));
  return Number.isFinite(number) ? Math.round(number * scale) : undefined;
}

/** "10 minutes, 28 seconds" / "1 hour, 2 minutes" → seconds. */
export function parseDuration(value: string | undefined): number | undefined {
  let seconds = 0;
  let found = false;
  for (const match of (value ?? '').matchAll(/(\d+)\s+(hour|minute|second)s?/gi)) {
    found = true;
    const unit = match[2].toLowerCase();
    seconds += Number(match[1]) * (unit === 'hour' ? 3600 : unit === 'minute' ? 60 : 1);
  }
  return found ? seconds : undefined;
}

const UNIT_MS: Record<string, number> = {
  second: 1_000,
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
  week: 7 * 86_400_000,
  month: 30 * 86_400_000,
  year: 365 * 86_400_000,
};

const MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

/** A post age as the apps print it, at the end of a label. */
export const POSTED_AGO =
  /(\d+\s+(?:second|minute|hour|day|week|month|year)s?\s+ago|just now|yesterday|(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}(?:,\s*\d{4})?)$/i;

/** A compact post age as X, Facebook, TikTok and LinkedIn print it: "13h", "2d", "3mo", "5 mins". */
export const SHORT_AGO = /^(\d+)\s?(s|m|min|mins|h|hr|hrs|d|w|mo|y|yr|yrs)$/;

const SHORT_UNIT: Record<string, string> = {
  s: 'second',
  m: 'minute',
  min: 'minute',
  mins: 'minute',
  h: 'hour',
  hr: 'hour',
  hrs: 'hour',
  d: 'day',
  w: 'week',
  mo: 'month',
  y: 'year',
  yr: 'year',
  yrs: 'year',
};

/**
 * Turns a post age into an approximate time, relative to when the feed showed
 * it. Returns undefined for anything it does not recognise.
 */
export function parsePostedAt(label: string | undefined, seenAt: number): number | undefined {
  const text = (label ?? '').trim().toLowerCase();
  if (!text) return undefined;
  if (text === 'just now') return seenAt;
  if (text === 'yesterday') return seenAt - UNIT_MS.day;
  const relative = /^(\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago$/.exec(text);
  if (relative) return seenAt - Number(relative[1]) * UNIT_MS[relative[2]];
  // Compact ages: "13h", "2d", "5m" (minutes), "3mo", "1y", "2 hrs", "5 mins".
  const compact = SHORT_AGO.exec(text);
  if (compact) return seenAt - Number(compact[1]) * UNIT_MS[SHORT_UNIT[compact[2]]];
  const date = /^([a-z]+)\s+(\d{1,2})(?:,\s*(\d{4}))?$/.exec(text);
  if (date) {
    // Full names ("november") and short ones ("nov", "sept").
    const month = date[1].length >= 3 ? MONTHS.findIndex((name) => name.startsWith(date[1])) : -1;
    if (month < 0) return undefined;
    const seen = new Date(seenAt);
    let year = date[3] ? Number(date[3]) : seen.getUTCFullYear();
    let time = Date.UTC(year, month, Number(date[2]));
    // "December 30" read on January 2 is last year's.
    if (!date[3] && time > seenAt + UNIT_MS.day) time = Date.UTC((year -= 1), month, Number(date[2]));
    return time;
  }
  return undefined;
}

/** Drops undefined counts; returns undefined when nothing is left. */
export function compactMetrics(metrics: PostMetrics): PostMetrics | undefined {
  const entries = Object.entries(metrics).filter(([, value]) => typeof value === 'number');
  return entries.length ? (Object.fromEntries(entries) as PostMetrics) : undefined;
}

/** The metadata fields of a post, for merging and copying. */
const META_KEYS = [
  'surface',
  'kind',
  'postedAt',
  'postedLabel',
  'suggested',
  'location',
  'audio',
  'collaborators',
  'verified',
  'durationSec',
] as const;

/**
 * Metadata of the same post read again: newer readings win for counts (they
 * change while the post is on screen), and fill in fields the earlier reading
 * did not have. The post age is kept from the first reading.
 */
export function mergeMetadata<T extends Partial<ParsedPost>>(current: T, fresh: Partial<ParsedPost>): T {
  const merged: T = { ...current };
  for (const key of META_KEYS) {
    if (merged[key] === undefined && fresh[key] !== undefined) {
      (merged as Record<string, unknown>)[key] = fresh[key];
    }
  }
  if (fresh.metrics) merged.metrics = { ...current.metrics, ...fresh.metrics };
  const links = mergeLinks(current.links, fresh.links);
  if (links) merged.links = links;
  return merged;
}

/** "911084" → "911K", "1200000" → "1.2M". */
export function formatCount(value: number): string {
  if (value >= 1e9) return `${trim(value / 1e9)}B`;
  if (value >= 1e6) return `${trim(value / 1e6)}M`;
  if (value >= 1e3) return `${trim(value / 1e3)}K`;
  return String(value);
}

function trim(value: number): string {
  return value >= 100 ? String(Math.round(value)) : value.toFixed(1).replace(/\.0$/, '');
}
