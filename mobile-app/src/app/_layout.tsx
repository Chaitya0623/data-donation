import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DonationProvider } from '../state/DonationProvider';
import { colors } from '../ui/kit';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <DonationProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.background },
            headerShadowVisible: false,
            headerTintColor: colors.primary,
            headerTitleStyle: { color: colors.text, fontWeight: '800' },
            contentStyle: { backgroundColor: colors.background },
          }}
        >
          <Stack.Screen name="index" options={{ title: 'Arbiter Data Donation' }} />
          <Stack.Screen name="setup" options={{ title: 'Turn on feed reading' }} />
          <Stack.Screen name="feed" options={{ title: 'Your feed' }} />
          <Stack.Screen name="report" options={{ title: 'What your feed showed you' }} />
          <Stack.Screen name="donate" options={{ title: 'Donate' }} />
          <Stack.Screen name="connect" options={{ title: 'Connect to Arbiter' }} />
          <Stack.Screen name="developer" options={{ title: 'Developer' }} />
        </Stack>
      </DonationProvider>
    </SafeAreaProvider>
  );
}
