import { requireNativeView } from 'expo';
import type { ComponentType } from 'react';
import { Platform, StyleSheet, View, type ViewProps } from 'react-native';

import { Button } from '../ui/kit';
import { feedObserver } from './feedObserver';

/**
 * iOS only: Apple's broadcast picker (FeedObserverModule's view), laid over
 * an ordinary button. A tap opens iOS's "Screen Broadcast" sheet with Arbiter
 * chosen; the donor taps Start Broadcast there. Apps cannot start a broadcast
 * themselves. Renders nothing elsewhere.
 */
let NativePicker: ComponentType<ViewProps> | null = null;
if (Platform.OS === 'ios' && feedObserver) {
  try {
    NativePicker = requireNativeView<ViewProps>('FeedObserver');
  } catch {
    NativePicker = null;
  }
}

export const broadcastAvailable = !!NativePicker;

export function BroadcastButton({ label, kind = 'primary' }: { label: string; kind?: 'primary' | 'secondary' }) {
  if (!NativePicker) return null;
  const Picker = NativePicker;
  return (
    <View>
      {/* The picker catches the tap; this button only shows through. */}
      <Button label={label} kind={kind} onPress={() => undefined} />
      <Picker style={StyleSheet.absoluteFill} />
    </View>
  );
}
