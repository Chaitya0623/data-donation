import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Text } from 'react-native';

import { DONATED_PLATFORMS, NOTICE_TEXT } from '../core/consent';
import { messageOf, useDonation, type DonationSummary } from '../state/DonationProvider';
import { Button, Card, Note, Screen, Section, Status, Title, styles } from '../ui/kit';

export default function Donate() {
  const donation = useDonation();
  const { settings, sightings, consentCurrent } = donation;
  const connection = settings.connection;
  const [busy, setBusy] = useState<'consent' | 'donate' | 'withdraw' | null>(null);
  const [summary, setSummary] = useState<DonationSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const waiting = sightings.filter(
    (sighting) => sighting.status === 'local' && DONATED_PLATFORMS.includes(sighting.platform),
  ).length;
  const donated = sightings.filter((sighting) => sighting.status === 'uploaded').length;

  const run = async (kind: 'consent' | 'donate' | 'withdraw', task: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    try {
      await task();
    } catch (cause) {
      setError(messageOf(cause, 'Something went wrong. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  const confirmWithdraw = () =>
    Alert.alert(
      'Withdraw your donation?',
      'Arbiter deletes everything you donated from this and every other device. Posts on this phone stay here.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Withdraw', style: 'destructive', onPress: () => void run('withdraw', donation.withdraw) },
      ],
    );

  return (
    <Screen>
      <Title body="Donating sends the public posts your feed showed you to Arbiter's researchers.">Donate</Title>

      <Card>
        <Status
          label="Arbiter"
          value={
            !connection
              ? 'Not connected'
              : connection.mode === 'demo'
                ? 'Demo mode'
                : `Connected as ${connection.displayName}`
          }
          detail={
            connection?.mode === 'demo'
              ? 'Nothing is sent. Donate shows what would be sent.'
              : connection?.mode === 'arbiter' && connection.teamName
                ? `Team: ${connection.teamName}`
                : undefined
          }
          tone={connection ? 'success' : 'neutral'}
        />
        <Button
          label={connection ? 'Change connection' : 'Connect to Arbiter'}
          kind={connection ? 'secondary' : 'primary'}
          onPress={() => router.push('/connect')}
        />
      </Card>

      {connection && (
        <Card>
          <Text style={styles.label}>What donating means</Text>
          <Text style={styles.detail}>{NOTICE_TEXT}</Text>
          {consentCurrent ? (
            <Note tone="success">You accepted this notice.</Note>
          ) : (
            <Button
              label="I agree"
              busy={busy === 'consent'}
              onPress={() => void run('consent', donation.acceptConsent)}
            />
          )}
        </Card>
      )}

      {connection && consentCurrent && (
        <Card>
          <Status
            label="Ready"
            value={`${waiting} post${waiting === 1 ? '' : 's'} waiting`}
            detail={`${donated} donated so far. Switch posts off on the Review screen first if you like.`}
          />
          <Button
            label={connection.mode === 'demo' ? 'Preview donation' : 'Donate now'}
            disabled={waiting === 0}
            busy={busy === 'donate'}
            onPress={() =>
              void run('donate', async () => {
                setSummary(await donation.donate());
              })
            }
          />
        </Card>
      )}

      {error && <Note tone="error">{error}</Note>}

      {summary && <SummaryCard summary={summary} demo={connection?.mode === 'demo'} />}

      {connection?.mode === 'arbiter' && (
        <>
          <Section>Withdraw</Section>
          <Button
            label="Withdraw everything I donated"
            kind="danger"
            busy={busy === 'withdraw'}
            onPress={confirmWithdraw}
          />
        </>
      )}
    </Screen>
  );
}

function SummaryCard({ summary, demo }: { summary: DonationSummary; demo: boolean }) {
  if (demo) {
    return (
      <Card>
        <Status
          label="Demo"
          value={`${summary.unknown} post${summary.unknown === 1 ? '' : 's'} would be checked`}
          detail="With a real connection, Arbiter first checks each author; only public ones are sent. This is exactly what one sent post looks like:"
        />
        <Text selectable style={[styles.note, { fontFamily: 'monospace' }]}>
          {summary.preview?.length ? JSON.stringify(summary.preview, null, 2) : 'No posts waiting.'}
        </Text>
      </Card>
    );
  }
  return (
    <Card>
      <Status label="Done" value={`${summary.sent} donated`} tone="success" />
      <Note>
        {summary.notPublic} from private accounts stay on this phone. {summary.unknown} could not be checked
        yet and will be checked next time.
        {summary.rejected ? ` Arbiter refused ${summary.rejected}.` : ''}
      </Note>
    </Card>
  );
}
