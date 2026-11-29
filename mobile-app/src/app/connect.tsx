import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { ARBITER_SERVERS, type ArbiterServer } from '../core/arbiter';
import { messageOf, useDonation } from '../state/DonationProvider';
import { Button, Card, Note, Screen, Section, Title, colors, styles } from '../ui/kit';

const SERVERS: { id: ArbiterServer; label: string }[] = [
  { id: 'production', label: 'Arbiter' },
  { id: 'localDev', label: 'Local dev (emulator)' },
];

export default function Connect() {
  const donation = useDonation();
  const [server, setServer] = useState<ArbiterServer>('production');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const normalised = code.replace(/[^A-Za-z0-9]/g, '');

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      await donation.connect(server, code);
      router.back();
    } catch (cause) {
      setError(messageOf(cause, 'Could not connect.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Title body='In Arbiter, open Profile ▸ API Keys ▸ "Data donation keys" ▸ Connect, then type the 8-character code here. It works once and expires after 10 minutes.'>
        Pair this phone
      </Title>

      <Card>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {SERVERS.map((option) => (
            <Pressable
              key={option.id}
              accessibilityRole="button"
              accessibilityState={{ selected: server === option.id }}
              onPress={() => setServer(option.id)}
              style={{
                backgroundColor: server === option.id ? colors.primary : colors.surface,
                borderColor: server === option.id ? colors.primary : '#b8c5d9',
                borderRadius: 999,
                borderWidth: 1,
                paddingHorizontal: 14,
                paddingVertical: 7,
              }}
            >
              <Text style={{ color: server === option.id ? '#fff' : colors.primaryText, fontWeight: '700' }}>
                {option.label}
              </Text>
            </Pressable>
          ))}
        </View>
        <Note>{ARBITER_SERVERS[server]}</Note>
        <TextInput
          value={code}
          onChangeText={setCode}
          placeholder="K7Q2-M9XD"
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          maxLength={9}
          accessibilityLabel="Pairing code"
          style={{
            backgroundColor: colors.surface,
            borderColor: '#b8c5d9',
            borderRadius: 12,
            borderWidth: 1,
            color: colors.text,
            fontSize: 20,
            letterSpacing: 3,
            padding: 14,
            textAlign: 'center',
          }}
        />
        <Button label="Connect" disabled={normalised.length !== 8} busy={busy} onPress={() => void connect()} />
        {error && <Note tone="error">{error}</Note>}
      </Card>

      <Section>Try it without Arbiter</Section>
      <Text style={styles.detail}>
        Demo mode lets you go through the whole flow. Nothing is sent over the network; Donate shows the
        exact data a real donation would send.
      </Text>
      <Button
        label="Use demo mode"
        kind="secondary"
        onPress={() => void donation.enableDemoMode().then(() => router.back())}
      />

      {donation.settings.connection && (
        <Button label="Disconnect" kind="danger" onPress={() => void donation.disconnect().then(() => router.back())} />
      )}
    </Screen>
  );
}
