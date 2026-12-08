import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { formatCount } from '../core/metadata';
import { NAME_ONLY_PLATFORMS, PLATFORM_LABEL } from '../core/platforms';
import {
  buildReport,
  displayAccount,
  recommendedShare,
  shareText,
  type RankedAccount,
  type ReportPeriod,
} from '../core/report';
import { SURFACE_LABEL } from '../core/surface';
import type { Sighting } from '../core/types';
import { useDonation } from '../state/DonationProvider';
import { Button, Card, Note, Screen, Section, colors, styles } from '../ui/kit';

const PERIODS: { id: ReportPeriod; label: string }[] = [
  { id: 'day', label: 'Today' },
  { id: 'week', label: '7 days' },
  { id: 'all', label: 'All' },
];

const KIND_LABEL: Record<string, string> = {
  photo: 'Photos',
  video: 'Videos',
  carousel: 'Carousels',
  reel: 'Reels',
  short: 'Shorts',
  live: 'Live',
  post: 'Posts',
};

export default function Report() {
  const { sightings } = useDonation();
  const [period, setPeriod] = useState<ReportPeriod>('week');
  // "Now" is when the screen opened, so the numbers don't shift while reading.
  const [openedAt] = useState(() => Date.now());
  const report = useMemo(() => buildReport(sightings, period, openedAt), [sightings, period, openedAt]);
  const share = recommendedShare(report);

  return (
    <Screen>
      <View style={local.chips}>
        {PERIODS.map((option) => (
          <Pressable
            key={option.id}
            accessibilityRole="button"
            accessibilityState={{ selected: period === option.id }}
            onPress={() => setPeriod(option.id)}
            style={[local.chip, period === option.id && local.chipActive]}
          >
            <Text style={[local.chipText, period === option.id && local.chipTextActive]}>{option.label}</Text>
          </Pressable>
        ))}
      </View>

      {report.posts === 0 ? (
        <Card>
          <Text style={styles.value}>Nothing noted {period === 'day' ? 'today' : 'yet'}.</Text>
          <Note>Switch collection on, then scroll Instagram or YouTube as usual. Come back here to see what they showed you.</Note>
          <Button label="Back to start" kind="secondary" onPress={() => router.back()} />
        </Card>
      ) : (
        <>
          <Card tone="tint">
            <Text style={local.big}>{report.posts}</Text>
            <Text style={local.bigLabel}>
              posts from {report.accounts} account{report.accounts === 1 ? '' : 's'}
            </Text>
            {share !== undefined && (
              <Text style={local.headline}>
                {share}% of your Instagram Home feed came from accounts you don&apos;t follow.
              </Text>
            )}
            {report.ads.posts > 0 && (
              <Text style={local.headline}>
                {report.ads.posts} {report.ads.posts === 1 ? 'was an ad' : 'were ads'}.
              </Text>
            )}
          </Card>

          <Section>Shown to you most</Section>
          <Card>
            <Ranking accounts={report.topAccounts} />
          </Card>

          {report.ads.posts > 0 && (
            <>
              <Section>Who paid to reach you</Section>
              <Card>
                <Ranking accounts={report.ads.advertisers} />
              </Card>
            </>
          )}

          <Section>Where it came from</Section>
          <Card>
            <Text style={styles.label}>App</Text>
            <Bars
              rows={report.byPlatform.map((row) => ({ label: PLATFORM_LABEL[row.platform], value: row.posts }))}
              total={report.posts}
            />
            {report.bySurface.length > 0 && (
              <>
                <Text style={styles.label}>Part of the app</Text>
                <Bars
                  rows={report.bySurface.map((row) => ({ label: SURFACE_LABEL[row.surface], value: row.posts }))}
                  total={report.posts}
                />
              </>
            )}
            {report.byKind.length > 0 && (
              <>
                <Text style={styles.label}>Type of post</Text>
                <Bars
                  rows={report.byKind.map((row) => ({ label: KIND_LABEL[row.kind] ?? row.kind, value: row.posts }))}
                  total={report.posts}
                />
              </>
            )}
            <Note>Older posts noted before an app update may not say where or what they were.</Note>
          </Card>

          <Section>Reach and freshness</Section>
          <Card>
            {report.mostViewed && <Biggest title="Most viewed post you were shown" post={report.mostViewed} />}
            {report.mostLiked && <Biggest title="Most liked post you were shown" post={report.mostLiked} />}
            {report.medianAgeHours !== undefined && (
              <Note>Half the posts reached you within {formatHours(report.medianAgeHours)} of being posted.</Note>
            )}
          </Card>

          <Button
            label="Share this summary"
            onPress={() => {
              Share.share({ message: shareText(report) }).catch(() => undefined);
            }}
          />
          <Note>
            This report is worked out on your phone and is never sent. Sharing sends only the text summary,
            to whoever you pick. Counts are from the posts this app could read, not everything you scrolled past.
          </Note>
        </>
      )}
    </Screen>
  );
}

function Ranking({ accounts }: { accounts: RankedAccount[] }) {
  if (!accounts.length) return <Note>None yet.</Note>;
  return (
    <View style={{ gap: 8 }}>
      {accounts.map((account, index) => (
        <View key={`${account.platform}:${account.handle}`} style={local.rankRow}>
          <Text style={local.rank}>{index + 1}</Text>
          <View style={styles.flex}>
            <Text style={local.rankName} numberOfLines={1}>
              {account.name && !NAME_ONLY_PLATFORMS.has(account.platform) ? `${account.name} ` : ''}
              {displayAccount(account)}
            </Text>
            <Text style={local.rankMeta}>{PLATFORM_LABEL[account.platform]}</Text>
          </View>
          <Text style={local.rankCount}>
            {account.posts} post{account.posts === 1 ? '' : 's'}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Bars({ rows, total }: { rows: { label: string; value: number }[]; total: number }) {
  return (
    <View style={{ gap: 6 }}>
      {rows.map((row) => (
        <View key={row.label} style={{ gap: 3 }}>
          <View style={local.barLabels}>
            <Text style={local.barLabel}>{row.label}</Text>
            <Text style={local.barValue}>{row.value}</Text>
          </View>
          <View style={local.barTrack}>
            <View style={[local.barFill, { width: `${Math.max(2, Math.round((row.value / total) * 100))}%` }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

function Biggest({ title, post }: { title: string; post: Sighting }) {
  const views = post.metrics?.views;
  const reach = title.includes('viewed') && views !== undefined ? `${formatCount(views)} views` : `${formatCount(post.metrics?.likes ?? 0)} likes`;
  return (
    <View style={{ gap: 2 }}>
      <Text style={styles.label}>{title}</Text>
      <Text style={local.rankName}>
        {displayAccount({ platform: post.platform, handle: post.authorHandle, name: post.authorName })} · {reach}
      </Text>
      {post.text ? (
        <Text style={styles.detail} numberOfLines={2}>
          {post.text}
        </Text>
      ) : null}
    </View>
  );
}

function formatHours(hours: number): string {
  if (hours < 1) return 'an hour';
  if (hours < 48) return `${Math.round(hours)} hour${Math.round(hours) === 1 ? '' : 's'}`;
  return `${Math.round(hours / 24)} days`;
}

const local = StyleSheet.create({
  chips: { flexDirection: 'row', gap: 8 },
  chip: { borderColor: '#b8c5d9', borderRadius: 999, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 7 },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.primaryText, fontWeight: '700' },
  chipTextActive: { color: '#fff' },
  big: { color: '#0f3f88', fontSize: 44, fontWeight: '900' },
  bigLabel: { color: '#36557f', fontSize: 16, fontWeight: '700', marginTop: -6 },
  headline: { color: '#0f3f88', fontSize: 17, fontWeight: '800', lineHeight: 23 },
  rankRow: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  rank: { color: colors.muted, fontSize: 15, fontWeight: '800', width: 18 },
  rankName: { color: colors.text, fontSize: 15, fontWeight: '800' },
  rankMeta: { color: colors.muted, fontSize: 12 },
  rankCount: { color: colors.primaryText, fontSize: 14, fontWeight: '700' },
  barLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  barLabel: { color: colors.text, fontSize: 14 },
  barValue: { color: colors.muted, fontSize: 14, fontWeight: '700' },
  barTrack: { backgroundColor: '#eef1f6', borderRadius: 4, height: 8, overflow: 'hidden' },
  barFill: { backgroundColor: colors.primary, borderRadius: 4, height: 8 },
});
