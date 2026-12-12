import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, Switch, Text, View } from 'react-native';

import { DONATED_PLATFORMS } from '../core/consent';
import { PLATFORM_BY_PACKAGE, PLATFORM_LABEL } from '../core/platforms';
import { messageOf, useDonation } from '../state/DonationProvider';
import { Button, Card, Note, Screen, Section, Status, colors, styles } from '../ui/kit';

export default function Home() {
  const donation = useDonation();
  const { status, sightings, settings, observerAvailable } = donation;
  const [busy, setBusy] = useState(false);

  const waiting = sightings.filter(
    (sighting) => sighting.status === 'local' && DONATED_PLATFORMS.includes(sighting.platform),
  ).length;
  const localOnly = sightings.filter((sighting) => !DONATED_PLATFORMS.includes(sighting.platform)).length;
  const uploaded = sightings.filter((sighting) => sighting.status === 'uploaded').length;
  const enabled = !!status?.serviceEnabled;
  // Switched on in settings, but Android has not started the service (it
  // can lag after an update or a crash). Collection would silently do nothing.
  const notRunning = enabled && !status?.serviceConnected;
  // The phone may stop the app in the background while battery optimisation applies.
  const batteryRestricted = enabled && status?.batteryUnrestricted === false;

  const toggleCollecting = async (next: boolean) => {
    setBusy(true);
    try {
      await donation.setCollecting(next);
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = () =>
    Alert.alert(
      'Delete everything on this phone?',
      'This pauses collection and deletes every post the app has noted. Posts already donated stay on Arbiter until you withdraw them.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            donation.deleteEverythingLocal().catch((cause) =>
              Alert.alert('Could not delete', messageOf(cause, 'Try again.')),
            );
          },
        },
      ],
    );

  return (
    <Screen>
      <Card tone="tint">
        <Text style={[styles.title, { color: '#0f3f88' }]}>See what your feed shows.</Text>
        <Text style={[styles.body, { color: '#36557f' }]}>
          While collection is on, this app notes the public posts Instagram, X, YouTube, Facebook, TikTok, LinkedIn, Reddit and Truth Social show you. Everything
          stays on this phone until you review it and choose to donate.
        </Text>
      </Card>

      {!observerAvailable ? (
        <Card>
          <Status
            label="Feed reading"
            value="Not available here"
            detail="Feed reading needs a build of this app with its native code (npx expo run:android or run:ios, or an EAS build). Expo Go cannot load it."
            tone="warning"
          />
        </Card>
      ) : (
        <>
          <Card>
            <Status
              label="1 · Feed reading"
              value={enabled ? 'Turned on' : 'Turned off'}
              detail={
                Platform.OS === 'ios'
                  ? enabled
                    ? 'The screen broadcast is running. Your iPhone reads X and Instagram feeds while collection is on.'
                    : 'Start the screen broadcast. It stops when you stop it or restart the phone.'
                  : enabled
                    ? 'Android lets this app read Instagram, X, YouTube, Facebook, TikTok, LinkedIn, Reddit and Truth Social screens while collection is on.'
                    : 'Allow it once in Android settings.'
              }
              tone={enabled ? 'success' : 'warning'}
            />
            {!enabled && <Button label="Turn on feed reading" onPress={() => router.push('/setup')} />}
            {notRunning && (
              <Note tone="error">
                Android has not started feed reading yet. If this lasts, switch it off and on again in
                accessibility settings.
              </Note>
            )}
            {batteryRestricted && (
              <>
                <Note>Your phone may stop feed reading in the background to save battery.</Note>
                <Button
                  label="Let it keep running"
                  kind="secondary"
                  onPress={() => void donation.openBatterySettings()}
                />
              </>
            )}
          </Card>

          <Card>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
              <View style={styles.flex}>
                <Status
                  label="2 · Collection"
                  value={status?.collecting ? 'On' : 'Paused'}
                  detail={
                    status?.collecting
                      ? lastSeenText(status.lastCaptureAt, status.lastApp)
                      : 'Nothing is read while paused.'
                  }
                  tone={status?.collecting ? 'success' : 'neutral'}
                />
              </View>
              <Switch
                accessibilityLabel="Collection"
                value={!!status?.collecting}
                disabled={!enabled || busy}
                onValueChange={(next) => void toggleCollecting(next)}
                trackColor={{ false: '#d8dce5', true: '#8bb8ff' }}
                thumbColor={status?.collecting ? colors.primary : '#f6f7fb'}
              />
            </View>
            {!!status?.blockedScreens && (
              <Note>{status.blockedScreens} private screens (messages, stories, settings) were skipped.</Note>
            )}
            {!!status?.droppedBecauseFull && (
              <Note tone="error">
                Storage for unprocessed screens is full. Open this app to process them.
              </Note>
            )}
          </Card>
        </>
      )}

      <Card>
        <Status
          label="3 · Review"
          value={`${sightings.length} post${sightings.length === 1 ? '' : 's'} noted`}
          detail={`${waiting} waiting to donate · ${uploaded} donated${localOnly ? ` · ${localOnly} YouTube (kept on this phone)` : ''}`}
        />
        <Button label="See what your feed showed you" onPress={() => router.push('/report')} />
        <Button label="Review your feed" kind="secondary" onPress={() => router.push('/feed')} />
      </Card>

      <Card>
        <Status
          label="4 · Donate"
          value={connectionLabel(settings.connection)}
          detail="Only posts from public accounts can leave this phone."
          tone={settings.connection ? 'success' : 'neutral'}
        />
        <Button label="Donate" kind="secondary" onPress={() => router.push('/donate')} />
      </Card>

      {donation.error && (
        <Card>
          <Note tone="error">{donation.error}</Note>
          <Button label="Dismiss" kind="secondary" onPress={donation.clearError} />
        </Card>
      )}

      <Section>Your controls</Section>
      <Note>
        Messages, stories, notifications, settings and anything you type are never read. You can pause
        at any time, switch off single posts before donating, delete everything on this phone, and
        withdraw what you donated.
      </Note>
      <Button label="Delete everything on this phone" kind="danger" onPress={confirmDelete} />
      <Button label="Developer tools" kind="secondary" onPress={() => router.push('/developer')} />
    </Screen>
  );
}

function connectionLabel(connection: ReturnType<typeof useDonation>['settings']['connection']): string {
  if (!connection) return 'Not connected';
  if (connection.mode === 'demo') return 'Demo mode (nothing is sent)';
  return `Connected as ${connection.displayName}`;
}

function lastSeenText(lastCaptureAt: number, lastApp: string | null): string {
  if (!lastCaptureAt) return 'Open Instagram or X and scroll as usual.';
  const platform = lastApp ? PLATFORM_BY_PACKAGE[lastApp] : undefined;
  const app = platform ? PLATFORM_LABEL[platform] : 'an app';
  const minutes = Math.round((Date.now() - lastCaptureAt) / 60_000);
  return `Last read ${app} ${minutes < 1 ? 'just now' : `${minutes} min ago`}.`;
}
