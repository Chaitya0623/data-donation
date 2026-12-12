import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DONATED_PLATFORMS } from '../core/consent';
import { displayLink } from '../core/links';
import { formatCount } from '../core/metadata';
import { SURFACE_LABEL } from '../core/surface';
import { NAME_ONLY_PLATFORMS, PLATFORM_LABEL } from '../core/platforms';
import type { DonationPlatform, Sighting, SightingStatus } from '../core/types';
import { useDonation } from '../state/DonationProvider';
import { colors } from '../ui/kit';

type Filter = 'all' | DonationPlatform | 'ads';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  ...(Object.keys(PLATFORM_LABEL) as DonationPlatform[]).map((id) => ({ id, label: PLATFORM_LABEL[id] })),
  { id: 'ads', label: 'Ads' },
];

const STATUS_LABEL: Record<SightingStatus, string> = {
  local: 'Will be donated if the author is public',
  excluded: 'Switched off — stays on this phone',
  not_public: 'Author not public — stays on this phone',
  uploaded: 'Donated',
  rejected: 'Arbiter refused it',
};

export default function Feed() {
  const { sightings, toggleExcluded } = useDonation();
  const [filter, setFilter] = useState<Filter>('all');
  const insets = useSafeAreaInsets();

  const visible = useMemo(
    () =>
      sightings.filter((sighting) =>
        filter === 'all' ? true : filter === 'ads' ? sighting.isSponsored : sighting.platform === filter,
      ),
    [sightings, filter],
  );

  return (
    <FlatList
      data={visible}
      keyExtractor={(item) => item.key}
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[local.list, { paddingBottom: 24 + insets.bottom }]}
      ListHeaderComponent={
        <View style={local.filters}>
          {FILTERS.map((option) => (
            <Pressable
              key={option.id}
              accessibilityRole="button"
              accessibilityState={{ selected: filter === option.id }}
              onPress={() => setFilter(option.id)}
              style={[local.chip, filter === option.id && local.chipActive]}
            >
              <Text style={[local.chipText, filter === option.id && local.chipTextActive]}>{option.label}</Text>
            </Pressable>
          ))}
        </View>
      }
      ListEmptyComponent={
        <Text style={local.empty}>
          Nothing noted yet. Switch collection on, then scroll Instagram or X as usual.
        </Text>
      }
      renderItem={({ item }) => <SightingRow sighting={item} onToggle={() => toggleExcluded(item.key)} />}
    />
  );
}

function SightingRow({ sighting, onToggle }: { sighting: Sighting; onToggle: () => void }) {
  const switchable =
    DONATED_PLATFORMS.includes(sighting.platform) &&
    (sighting.status === 'local' || sighting.status === 'excluded');
  // Real handles get an "@"; channel, page, people's and advertiser names are not handles.
  // On YouTube only Shorts give handles; video cards give a channel name (authorName set).
  const isHandle =
    !sighting.isSponsored &&
    !(NAME_ONLY_PLATFORMS.has(sighting.platform) && sighting.authorName) &&
    /^[A-Za-z0-9._-]+$/.test(sighting.authorHandle);
  return (
    <View style={local.row}>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={local.meta}>
          {PLATFORM_LABEL[sighting.platform]}
          {sighting.isSponsored ? ' · Ad' : ''} · {new Date(sighting.firstSeenAt).toLocaleString()}
        </Text>
        <Text style={local.author}>
          {sighting.authorName && sighting.authorName !== sighting.authorHandle ? `${sighting.authorName} ` : ''}
          {isHandle ? '@' : ''}
          {sighting.authorHandle}
        </Text>
        {sighting.text ? (
          <Text style={local.text} numberOfLines={4}>
            {sighting.text}
          </Text>
        ) : null}
        {details(sighting) ? <Text style={local.details}>{details(sighting)}</Text> : null}
        <Text style={local.status}>
          {!DONATED_PLATFORMS.includes(sighting.platform) && sighting.status === 'local'
            ? `Stays on this phone (${PLATFORM_LABEL[sighting.platform]} donations are not enabled yet)`
            : STATUS_LABEL[sighting.status]}
          {sighting.rejectedReason ? ` (${sighting.rejectedReason})` : ''}
        </Text>
      </View>
      {switchable && (
        <Switch
          accessibilityLabel={`Donate post by ${sighting.authorHandle}`}
          value={sighting.status === 'local'}
          onValueChange={onToggle}
          trackColor={{ false: '#d8dce5', true: '#8bb8ff' }}
          thumbColor={sighting.status === 'local' ? colors.primary : '#f6f7fb'}
        />
      )}
    </View>
  );
}

const KIND_LABEL: Record<NonNullable<Sighting['kind']>, string> = {
  photo: 'Photo',
  video: 'Video',
  carousel: 'Carousel',
  reel: 'Reel',
  short: 'Short',
  live: 'Live',
  post: 'Post',
};

/** "Reel · posted 9 hours ago · 911K likes · 1.4K comments · Suggested to you" */
function details(sighting: Sighting): string {
  const parts: string[] = [];
  if (sighting.surface) parts.push(`In ${SURFACE_LABEL[sighting.surface]}`);
  if (sighting.kind) parts.push(KIND_LABEL[sighting.kind]);
  if (sighting.durationSec !== undefined) parts.push(formatDuration(sighting.durationSec));
  if (sighting.postedLabel) parts.push(`posted ${sighting.postedLabel}`);
  const metrics = sighting.metrics ?? {};
  if (metrics.views !== undefined) parts.push(`${formatCount(metrics.views)} views`);
  if (metrics.watching !== undefined) parts.push(`${formatCount(metrics.watching)} watching`);
  if (metrics.likes !== undefined) parts.push(`${formatCount(metrics.likes)} likes`);
  if (metrics.comments !== undefined) parts.push(`${formatCount(metrics.comments)} comments`);
  if (metrics.shares !== undefined) parts.push(`${formatCount(metrics.shares)} shares`);
  if (sighting.location) parts.push(`📍 ${sighting.location}`);
  if (sighting.audio) parts.push(`♪ ${sighting.audio}`);
  if (sighting.collaborators?.length) parts.push(`with ${sighting.collaborators.join(', ')}`);
  for (const link of sighting.links ?? []) parts.push(`🔗 ${displayLink(link)}`);
  if (sighting.verified) parts.push('Verified');
  if (sighting.suggested) parts.push('Suggested to you');
  return parts.join(' · ');
}

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

const local = StyleSheet.create({
  list: { gap: 10, padding: 16 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  chip: { borderColor: '#b8c5d9', borderRadius: 999, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 7 },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.primaryText, fontWeight: '700' },
  chipTextActive: { color: '#fff' },
  empty: { color: colors.muted, fontSize: 15, lineHeight: 22, marginTop: 24, textAlign: 'center' },
  row: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    padding: 14,
  },
  meta: { color: colors.primary, fontSize: 12, fontWeight: '800', textTransform: 'uppercase' },
  author: { color: colors.text, fontSize: 15, fontWeight: '800' },
  text: { color: '#364152', fontSize: 14, lineHeight: 20 },
  details: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  status: { color: colors.muted, fontSize: 12 },
});
