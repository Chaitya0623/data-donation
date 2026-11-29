import { Alert, Share, Text } from 'react-native';

import { useDonation } from '../state/DonationProvider';
import { Button, Card, Note, Screen, Status, Title, styles } from '../ui/kit';

/**
 * Parser tuning for the team. Shows the last raw screens the observer read
 * and what the parser made of them. Raw screens can contain other people's
 * content: use a test account and share only with the team.
 */
export default function Developer() {
  const { recentSnapshots, status, sightings } = useDonation();

  const share = (index: number) => {
    const entry = recentSnapshots[index];
    if (!entry) return;
    Alert.alert(
      'Share a raw screen?',
      'It holds everything that was on screen in that app. Share it only from a test account.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Share',
          onPress: () => void Share.share({ message: JSON.stringify(entry.snapshot) }),
        },
      ],
    );
  };

  return (
    <Screen>
      <Title body="Use this to check and tune the per-app parsers (src/core/platforms.ts). Save shared screens as fixtures in test/.">
        Parser check
      </Title>

      <Card>
        <Status
          label="Observer"
          value={status ? `${status.pendingSnapshots} screens waiting` : 'Unavailable'}
          detail={
            status
              ? `Service ${status.serviceConnected ? 'connected' : 'not connected'} · ${status.blockedScreens} blocked screens · ${sightings.length} posts noted`
              : undefined
          }
        />
      </Card>

      {recentSnapshots.length === 0 && (
        <Note>
          No screens read since the app opened. Turn collection on, scroll Instagram or X, then return.
        </Note>
      )}

      {recentSnapshots.map((entry, index) =>
        entry.blocked ? (
          <Card key={`${entry.snapshot.at}-${index}`}>
            <Text style={styles.label}>
              {entry.snapshot.app} · {new Date(entry.snapshot.at).toLocaleTimeString()}
            </Text>
            <Note>Blocked screen ({entry.snapshot.screen}). Its content was discarded and is not shown.</Note>
          </Card>
        ) : (
          <Card key={`${entry.snapshot.at}-${index}`}>
            <Text style={styles.label}>
              {entry.snapshot.app} · {new Date(entry.snapshot.at).toLocaleTimeString()}
            </Text>
            <Text style={styles.detail}>
              {entry.snapshot.nodes.length} elements · screen {entry.snapshot.screen || 'unknown'}
            </Text>
            <Text style={styles.value}>
              {entry.posts.length} post{entry.posts.length === 1 ? '' : 's'} recognised
            </Text>
            {entry.posts.map((post, postIndex) => (
              <Note key={postIndex}>
                @{post.authorHandle}
                {post.isSponsored ? ' (ad)' : ''}: {post.text?.slice(0, 120) ?? '(no text)'}
              </Note>
            ))}
            <Text selectable numberOfLines={12} style={[styles.note, { fontFamily: 'monospace' }]}>
              {entry.snapshot.nodes
                .slice(0, 40)
                .map((node) => `${node.id ?? '-'} | ${(node.t ?? node.d ?? '').slice(0, 80)}`)
                .join('\n')}
            </Text>
            <Button label="Share raw screen" kind="secondary" onPress={() => share(index)} />
          </Card>
        ),
      )}
    </Screen>
  );
}
