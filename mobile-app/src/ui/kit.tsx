import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export const colors = {
  background: '#f7f8fc',
  surface: '#ffffff',
  border: '#e5e8f0',
  text: '#111827',
  muted: '#5b6678',
  primary: '#1463d8',
  primaryText: '#174d9d',
  success: '#1f8a5b',
  warning: '#a15c00',
  danger: '#b42318',
  tint: '#e9f2ff',
};

export function Screen({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={styles.screen}
      // Without this, the first tap with the keyboard open only closes the
      // keyboard, so "Connect" after typing a code seems to do nothing.
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.content, { paddingBottom: 32 + insets.bottom }]}
    >
      {children}
    </ScrollView>
  );
}

export function Title({ children, body }: { children: string; body?: string }) {
  return (
    <View style={styles.titleBlock}>
      <Text style={styles.title}>{children}</Text>
      {body ? <Text style={styles.body}>{body}</Text> : null}
    </View>
  );
}

export function Card({ children, tone = 'plain' }: { children: ReactNode; tone?: 'plain' | 'tint' }) {
  return <View style={[styles.card, tone === 'tint' && styles.tintCard]}>{children}</View>;
}

export function Status({
  label,
  value,
  detail,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  detail?: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
}) {
  return (
    <View style={styles.status}>
      <View style={[styles.dot, { backgroundColor: DOT[tone] }]} />
      <View style={styles.flex}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value}>{value}</Text>
        {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      </View>
    </View>
  );
}

const DOT = {
  neutral: '#c4cbd8',
  success: colors.success,
  warning: colors.warning,
  danger: colors.danger,
};

export function Button({
  label,
  onPress,
  kind = 'primary',
  disabled = false,
  busy = false,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  busy?: boolean;
}) {
  const inactive = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        kind === 'primary' && styles.primary,
        kind === 'secondary' && styles.secondary,
        kind === 'danger' && styles.dangerButton,
        inactive && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={kind === 'primary' ? '#fff' : colors.primary} />
      ) : (
        <Text
          style={[
            styles.buttonText,
            kind === 'primary' && styles.primaryText,
            kind === 'secondary' && styles.secondaryText,
            kind === 'danger' && styles.dangerText,
          ]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

export function Note({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'error' | 'success' }) {
  return (
    <Text style={[styles.note, tone === 'error' && styles.error, tone === 'success' && styles.successText]}>
      {children}
    </Text>
  );
}

export function Section({ children }: { children: string }) {
  return <Text style={styles.section}>{children}</Text>;
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { gap: 12, padding: 20 },
  flex: { flex: 1 },
  titleBlock: { marginBottom: 4 },
  title: { color: colors.text, fontSize: 26, fontWeight: '800' },
  body: { color: colors.muted, fontSize: 15, lineHeight: 22, marginTop: 6 },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
    padding: 16,
  },
  tintCard: { backgroundColor: colors.tint, borderColor: colors.tint },
  status: { alignItems: 'flex-start', flexDirection: 'row', gap: 12 },
  dot: { borderRadius: 6, height: 12, marginTop: 4, width: 12 },
  label: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  value: { color: colors.text, fontSize: 17, fontWeight: '800', marginTop: 2 },
  detail: { color: colors.muted, fontSize: 14, lineHeight: 20, marginTop: 2 },
  button: { alignItems: 'center', borderRadius: 12, minHeight: 50, justifyContent: 'center', padding: 14 },
  primary: { backgroundColor: colors.primary },
  secondary: { backgroundColor: colors.surface, borderColor: '#b8c5d9', borderWidth: 1 },
  dangerButton: { backgroundColor: colors.surface, borderColor: '#f1b5ae', borderWidth: 1 },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.8 },
  buttonText: { fontSize: 16, fontWeight: '800' },
  primaryText: { color: '#fff' },
  secondaryText: { color: colors.primaryText },
  dangerText: { color: colors.danger },
  note: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  error: { color: colors.danger, fontSize: 14 },
  successText: { color: colors.success, fontSize: 14 },
  section: { color: colors.text, fontSize: 17, fontWeight: '800', marginTop: 12 },
});
