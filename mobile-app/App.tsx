import { StatusBar } from 'expo-status-bar';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { useEffect, useMemo, useState } from 'react';
import {
  AppState,
  Image,
  NativeModules,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';

type Screen =
  | 'home'
  | 'import'
  | 'review'
  | 'connect'
  | 'queue'
  | 'captureLab'
  | 'wrapper'
  | 'nativeCapture';

type DonationItem = {
  id: string;
  platform: string;
  title: string;
  size: string;
  eligible: boolean;
  selected: boolean;
};

type CaptureStatus = {
  active: boolean;
  frameCount: number;
  latestFrameUri: string | null;
  error: string | null;
};

type CaptureBridge = {
  startCapture: () => Promise<boolean>;
  getCaptureStatus: () => Promise<CaptureStatus>;
  stopCapture: () => Promise<void>;
  clearFrames: () => Promise<void>;
};

const captureBridge = NativeModules.ScreenCapture as CaptureBridge | undefined;

export default function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [items, setItems] = useState<DonationItem[]>([]);
  const [consent, setConsent] = useState(false);
  const [pairingCode, setPairingCode] = useState('');
  const [connected, setConnected] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [uploaded, setUploaded] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importedFile, setImportedFile] = useState<string | null>(null);
  const [captureStatus, setCaptureStatus] = useState<CaptureStatus>({
    active: false,
    frameCount: 0,
    latestFrameUri: null,
    error: null,
  });
  const [captureMessage, setCaptureMessage] = useState<string | null>(null);
  const [wrapperError, setWrapperError] = useState<string | null>(null);
  const selectedCount = useMemo(
    () => items.filter((item) => item.selected && item.eligible).length,
    [items],
  );

  const refreshCaptureStatus = async () => {
    if (Platform.OS !== 'android' || !captureBridge) return;
    try {
      setCaptureStatus(await captureBridge.getCaptureStatus());
    } catch (error) {
      setCaptureMessage(error instanceof Error ? error.message : 'Could not read capture status.');
    }
  };

  useEffect(() => {
    if (Platform.OS !== 'android' || !captureBridge) return;
    const refresh = () => void refreshCaptureStatus();
    refresh();
    const interval = setInterval(refresh, 2000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, []);

  const startCapture = async () => {
    setCaptureMessage(null);
    if (Platform.OS !== 'android' || !captureBridge) {
      setCaptureMessage('Native app-window capture is only available in the Android prototype.');
      return;
    }

    try {
      const approved = await captureBridge.startCapture();
      if (!approved) setCaptureMessage('Screen capture was cancelled.');
      await refreshCaptureStatus();
    } catch (error) {
      setCaptureMessage(error instanceof Error ? error.message : 'Could not start screen capture.');
    }
  };

  const stopCapture = async () => {
    if (!captureBridge) return;
    setCaptureMessage(null);
    try {
      await captureBridge.stopCapture();
      await refreshCaptureStatus();
      setCaptureMessage('Capture stopped. Frames remain in this app’s private cache.');
    } catch (error) {
      setCaptureMessage(error instanceof Error ? error.message : 'Could not stop screen capture.');
    }
  };

  const deleteCapture = async () => {
    if (!captureBridge) return;
    setCaptureMessage(null);
    try {
      await captureBridge.clearFrames();
      await refreshCaptureStatus();
      setCaptureMessage('Local capture frames deleted.');
    } catch (error) {
      setCaptureMessage(error instanceof Error ? error.message : 'Could not delete capture frames.');
    }
  };

  const toggleItem = (id: string) => {
    setItems((current) =>
      current.map((item) =>
        item.id === id && item.eligible
          ? { ...item, selected: !item.selected }
          : item,
      ),
    );
  };

  const connect = () => {
    if (pairingCode.trim().length < 8) return;
    setConnected(true);
    setDemoMode(false);
    setScreen('home');
  };

  const enableDemoMode = () => {
    setConnected(true);
    setDemoMode(true);
    setScreen('home');
  };

  const simulateUpload = () => {
    setUploaded(true);
  };

  const importExport = async (platform: string) => {
    setImportError(null);
    const result = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      type: ['application/json', 'text/json', 'text/plain'],
    });
    if (result.canceled) return;

    try {
      const file = result.assets[0];
      const contents = await FileSystem.readAsStringAsync(file.uri);
      const imported = parseExport(contents, platform);
      setItems(imported);
      setImportedFile(file.name);
      setConsent(false);
      setScreen('review');
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Could not parse this file.');
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>ARBITER</Text>
          <Text style={styles.title}>Data Donation</Text>
        </View>
        {screen !== 'home' && (
          <Pressable
            onPress={() =>
              setScreen(screen === 'wrapper' || screen === 'nativeCapture' ? 'captureLab' : 'home')
            }
            style={styles.backButton}
          >
            <Text style={styles.backText}>Home</Text>
          </Pressable>
        )}
      </View>

      {screen === 'wrapper' ? (
        <View style={styles.webScreen}>
          <View style={styles.webToolbar}>
            <Text style={styles.helper}>
              Embedded Instagram mobile web. No page data is read or uploaded.
            </Text>
            <PrimaryButton
              label={captureStatus.active ? 'Capture is active' : 'Start local screen capture'}
              disabled={captureStatus.active || Platform.OS !== 'android'}
              onPress={() => void startCapture()}
            />
            <SecondaryButton
              label="Stop local capture"
              disabled={!captureStatus.active}
              onPress={() => void stopCapture()}
            />
            {captureStatus.active && (
              <Text style={styles.helper}>
                {captureStatus.frameCount} local frames captured. Return here and stop when done.
              </Text>
            )}
            {captureMessage && <Text style={styles.helper}>{captureMessage}</Text>}
            {wrapperError && <Text style={styles.error}>{wrapperError}</Text>}
          </View>
          <WebView
            source={{ uri: 'https://www.instagram.com/' }}
            style={styles.webView}
            javaScriptEnabled
            onError={() => setWrapperError('Instagram mobile web could not be loaded in this WebView.')}
          />
        </View>
      ) : (
      <ScrollView contentContainerStyle={styles.content}>
        {screen === 'home' && (
          <>
            <View style={styles.hero}>
              <Text style={styles.heroTitle}>Your data, your choice.</Text>
              <Text style={styles.heroBody}>
                Review imported data locally, or try the two opt-in feed-capture
                experiments. Capture frames stay on this device.
              </Text>
            </View>

            <StatusCard
              label="Arbiter connection"
              value={connected ? (demoMode ? 'Local demo mode' : 'Connected') : 'Not connected'}
              detail={
                connected
                  ? demoMode
                    ? 'No data leaves this device.'
                    : 'Ready to upload reviewed items.'
                  : 'Optional for local review.'
              }
              tone={connected ? 'success' : 'neutral'}
            />
            <StatusCard
              label="Donation queue"
              value={selectedCount ? `${selectedCount} items ready` : 'Nothing selected'}
              detail="Items remain on this device until you approve them."
              tone="neutral"
            />

            <PrimaryButton label="Import data export" onPress={() => setScreen('import')} />
            <PrimaryButton
              label="Test feed capture approaches"
              onPress={() => setScreen('captureLab')}
            />
            <SecondaryButton label="Review donation" onPress={() => setScreen('review')} />
            <SecondaryButton
              label={connected ? 'View upload queue' : 'Connect to Arbiter'}
              onPress={() => setScreen(connected ? 'queue' : 'connect')}
            />

            <Text style={styles.sectionTitle}>Privacy promise</Text>
            <Text style={styles.muted}>
              Capture is never automatic. Android requires system approval and
              limits this prototype to 30 local frames total until you delete
              them. Nothing is uploaded, and you can delete them in the app.
            </Text>
          </>
        )}

        {screen === 'captureLab' && (
          <>
            <ScreenIntro
              title="Compare capture approaches"
              body="The embedded-web test asks you to browse inside this app. Native app-window capture asks Android to share a selected app window. Neither experiment uploads data."
            />
            <StatusCard
              label="Android screen capture"
              value={captureStatus.active ? 'Session active' : `${captureStatus.frameCount} local frames`}
              detail={
                Platform.OS === 'android'
                  ? 'Samples every 2 seconds; up to 30 local frames total until deleted.'
                  : 'Native app-window capture is not implemented for iOS.'
              }
              tone={captureStatus.active ? 'success' : 'neutral'}
            />
            <PrimaryButton
              label="Try embedded mobile web"
              onPress={() => {
                setWrapperError(null);
                setScreen('wrapper');
              }}
            />
            <SecondaryButton
              label="Try native app-window capture"
              onPress={() => setScreen('nativeCapture')}
            />
            <Text style={styles.helper}>
              The embedded-web route is not the native social app. On Android
              14+, the system picker lets you choose which app window to share.
              This prototype stores screenshots locally and does not run OCR.
            </Text>
          </>
        )}

        {screen === 'nativeCapture' && (
          <>
            <ScreenIntro
              title="Native app-window capture"
              body="Start a system-approved session, choose the social app window when Android asks, scroll there, then return here and stop."
            />
            {Platform.OS === 'android' ? (
              <>
                <StatusCard
                  label="Capture session"
                  value={captureStatus.active ? 'Active' : 'Stopped'}
                  detail={`${captureStatus.frameCount} saved locally; 30-frame total limit.`}
                  tone={captureStatus.active ? 'success' : 'neutral'}
                />
                {captureStatus.latestFrameUri && (
                  <Image
                    accessibilityLabel="Most recently captured local frame"
                    source={{ uri: captureStatus.latestFrameUri }}
                    style={styles.framePreview}
                    resizeMode="contain"
                  />
                )}
                <PrimaryButton
                  label="Start system capture"
                  disabled={captureStatus.active}
                  onPress={() => void startCapture()}
                />
                <SecondaryButton
                  label="Stop capture"
                  disabled={!captureStatus.active}
                  onPress={() => void stopCapture()}
                />
                <SecondaryButton
                  label="Delete local frames"
                  disabled={captureStatus.active || captureStatus.frameCount === 0}
                  onPress={() => void deleteCapture()}
                />
                {captureStatus.error && <Text style={styles.error}>{captureStatus.error}</Text>}
                {captureMessage && <Text style={styles.helper}>{captureMessage}</Text>}
                <Text style={styles.helper}>
                  Frames are sampled every 2 seconds and capped at 30. Avoid
                  messages, notifications, and other private screens. There is
                  no OCR, background upload, or access to app caches.
                </Text>
              </>
            ) : (
              <Text style={styles.helper}>
                This native capture prototype currently requires Android 14 or
                newer. iOS needs a separate ReplayKit feasibility test.
              </Text>
            )}
          </>
        )}

        {screen === 'import' && (
          <>
            <ScreenIntro
              title="Bring in your data"
              body="Choose an export downloaded from a social platform. Parsing happens locally before anything can be donated."
            />
            {['Instagram', 'X', 'TikTok', 'Facebook'].map((platform) => (
                <SecondaryButton
                  key={platform}
                  label={`Choose ${platform} JSON export`}
                  onPress={() => void importExport(platform)}
                />
            ))}
            {importError && <Text style={styles.error}>{importError}</Text>}
            <Text style={styles.helper}>
              JSON files are read locally and never uploaded by the import step.
              ZIP exports and platform-specific schemas need dedicated adapters.
            </Text>
          </>
        )}

        {screen === 'review' && (
          <>
            <ScreenIntro
              title="Review before donating"
              body="Only items marked public can be selected. Unknown visibility stays on your device."
            />
            {importedFile && <Text style={styles.importedFile}>Imported: {importedFile}</Text>}
            {items.length === 0 && (
              <Text style={styles.helper}>No data imported yet. Go back and choose a JSON export.</Text>
            )}
            {items.map((item) => (
              <View key={item.id} style={styles.itemCard}>
                <View style={styles.itemText}>
                  <Text style={styles.itemPlatform}>{item.platform}</Text>
                  <Text style={styles.itemTitle}>{item.title}</Text>
                  <Text style={styles.itemMeta}>{item.size} · {item.eligible ? 'Public' : 'Not eligible'}</Text>
                </View>
                <Switch
                  value={item.selected}
                  onValueChange={() => toggleItem(item.id)}
                  disabled={!item.eligible}
                  trackColor={{ false: '#d8dce5', true: '#8bb8ff' }}
                  thumbColor={item.selected ? '#1463d8' : '#f6f7fb'}
                />
              </View>
            ))}
            <View style={styles.consentRow}>
              <Switch
                value={consent}
                onValueChange={setConsent}
                trackColor={{ false: '#d8dce5', true: '#8bb8ff' }}
                thumbColor={consent ? '#1463d8' : '#f6f7fb'}
              />
              <Text style={styles.consentText}>
                I understand that selected public items will be uploaded to
                Arbiter for analysis.
              </Text>
            </View>
            <PrimaryButton
              label={`Approve ${selectedCount} item${selectedCount === 1 ? '' : 's'}`}
              disabled={!consent || selectedCount === 0}
              onPress={() => setScreen(connected ? 'queue' : 'connect')}
            />
          </>
        )}

        {screen === 'connect' && (
          <>
            <ScreenIntro
              title="Connect to Arbiter"
              body="Create a donation key in Arbiter under Profile → API Keys, then enter the one-time pairing code here. Or use local demo mode to test the app without a server."
            />
            <TextInput
              value={pairingCode}
              onChangeText={setPairingCode}
              placeholder="XXXX-XXXX"
              autoCapitalize="characters"
              autoCorrect={false}
              style={styles.input}
              accessibilityLabel="Arbiter pairing code"
            />
            <PrimaryButton
              label="Connect securely"
              disabled={pairingCode.trim().length < 8}
              onPress={connect}
            />
            <SecondaryButton label="Use local demo mode" onPress={enableDemoMode} />
            <Text style={styles.helper}>
              The production integration will exchange this code for an
              upload-only donation key. The key must be stored in platform
              secure storage before this screen ships.
            </Text>
          </>
        )}

        {screen === 'queue' && (
          <>
            <ScreenIntro
              title="Upload queue"
              body="Uploads use the same presign → direct storage upload → commit flow as the browser client."
            />
            <StatusCard
              label="Ready"
              value={`${selectedCount} reviewed item${selectedCount === 1 ? '' : 's'}`}
              detail={uploaded ? 'Demo upload completed locally.' : 'Waiting for the Arbiter API adapter.'}
              tone="neutral"
            />
            <StatusCard
              label="Privacy check"
              value="Passed locally"
              detail="Only public, selected items are eligible."
              tone="success"
            />
            {demoMode && !uploaded && (
              <PrimaryButton label="Simulate local upload" onPress={simulateUpload} />
            )}
            <SecondaryButton label="Back to home" onPress={() => setScreen('home')} />
            <Text style={styles.helper}>
              {demoMode
                ? 'Demo mode simulates success and never sends data over the network.'
                : 'Resumable background transfers, retries, and signed upload URLs will be added when the deployed Arbiter API base URL is provided.'}
            </Text>
          </>
        )}
      </ScrollView>
      )}
    </SafeAreaView>
  );
}

function ScreenIntro({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.intro}>
      <Text style={styles.screenTitle}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
    </View>
  );
}

function StatusCard({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  tone: 'success' | 'neutral';
}) {
  return (
    <View style={styles.statusCard}>
      <View style={[styles.statusDot, tone === 'success' && styles.successDot]} />
      <View style={styles.statusCopy}>
        <Text style={styles.cardLabel}>{label}</Text>
        <Text style={styles.cardValue}>{value}</Text>
        <Text style={styles.cardDetail}>{detail}</Text>
      </View>
    </View>
  );
}

function PrimaryButton({
  label,
  onPress,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.primaryButton, disabled && styles.disabledButton]}
    >
      <Text style={styles.primaryButtonText}>{label}</Text>
    </Pressable>
  );
}

function SecondaryButton({
  label,
  onPress,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.secondaryButton, disabled && styles.disabledSecondaryButton]}
    >
      <Text style={styles.secondaryButtonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#f7f8fc' },
  header: {
    alignItems: 'center',
    borderBottomColor: '#e5e8f0',
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingVertical: 16,
  },
  eyebrow: { color: '#1463d8', fontSize: 12, fontWeight: '800', letterSpacing: 2 },
  title: { color: '#111827', fontSize: 20, fontWeight: '800', marginTop: 2 },
  backButton: { padding: 8 },
  backText: { color: '#1463d8', fontSize: 15, fontWeight: '700' },
  content: { gap: 12, padding: 22, paddingBottom: 40 },
  webScreen: { flex: 1 },
  webToolbar: { gap: 8, padding: 12 },
  webView: { flex: 1 },
  framePreview: {
    alignSelf: 'center',
    backgroundColor: '#e5e8f0',
    height: 300,
    width: '100%',
  },
  hero: { backgroundColor: '#e9f2ff', borderRadius: 18, marginBottom: 8, padding: 22 },
  heroTitle: { color: '#0f3f88', fontSize: 27, fontWeight: '800', lineHeight: 33 },
  heroBody: { color: '#36557f', fontSize: 15, lineHeight: 22, marginTop: 10 },
  statusCard: {
    alignItems: 'flex-start',
    backgroundColor: '#fff',
    borderColor: '#e5e8f0',
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    padding: 16,
  },
  statusDot: { backgroundColor: '#c4cbd8', borderRadius: 6, height: 12, marginTop: 4, width: 12 },
  successDot: { backgroundColor: '#22a06b' },
  statusCopy: { flex: 1, marginLeft: 12 },
  cardLabel: { color: '#647084', fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  cardValue: { color: '#111827', fontSize: 18, fontWeight: '800', marginTop: 4 },
  cardDetail: { color: '#647084', fontSize: 14, lineHeight: 20, marginTop: 3 },
  primaryButton: { alignItems: 'center', backgroundColor: '#1463d8', borderRadius: 12, padding: 16 },
  disabledButton: { backgroundColor: '#aeb8c9' },
  primaryButtonText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  secondaryButton: {
    alignItems: 'center',
    backgroundColor: '#fff',
    borderColor: '#b8c5d9',
    borderRadius: 12,
    borderWidth: 1,
    padding: 15,
  },
  secondaryButtonText: { color: '#174d9d', fontSize: 16, fontWeight: '700' },
  disabledSecondaryButton: { opacity: 0.45 },
  sectionTitle: { color: '#111827', fontSize: 18, fontWeight: '800', marginTop: 18 },
  muted: { color: '#647084', fontSize: 14, lineHeight: 21 },
  intro: { marginBottom: 10 },
  screenTitle: { color: '#111827', fontSize: 27, fontWeight: '800' },
  body: { color: '#647084', fontSize: 15, lineHeight: 22, marginTop: 8 },
  helper: { color: '#647084', fontSize: 13, lineHeight: 20, marginTop: 4 },
  error: { color: '#b42318', fontSize: 14, lineHeight: 20, marginTop: 4 },
  importedFile: { color: '#364152', fontSize: 13, fontWeight: '700' },
  itemCard: {
    alignItems: 'center',
    backgroundColor: '#fff',
    borderColor: '#e5e8f0',
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 16,
  },
  itemText: { flex: 1, paddingRight: 12 },
  itemPlatform: { color: '#1463d8', fontSize: 12, fontWeight: '800', textTransform: 'uppercase' },
  itemTitle: { color: '#111827', fontSize: 16, fontWeight: '700', marginTop: 4 },
  itemMeta: { color: '#647084', fontSize: 13, marginTop: 5 },
  consentRow: { alignItems: 'center', flexDirection: 'row', marginVertical: 4 },
  consentText: { color: '#364152', flex: 1, fontSize: 14, lineHeight: 20, marginLeft: 10 },
  input: {
    backgroundColor: '#fff',
    borderColor: '#b8c5d9',
    borderRadius: 12,
    borderWidth: 1,
    color: '#111827',
    fontSize: 18,
    letterSpacing: 3,
    padding: 16,
    textAlign: 'center',
  },
});

function parseExport(contents: string, platform: string): DonationItem[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(contents);
  } catch {
    throw new Error('This file is not valid JSON. ZIP exports are not supported yet.');
  }

  const records = findRecords(parsed);
  if (records.length === 0) {
    throw new Error('No post records were found. Expected a JSON array or a posts/data array.');
  }

  return records.slice(0, 500).map((record, index) => {
    const value = asRecord(record);
    const visibility = String(value.visibility ?? value.audience ?? '').toLowerCase();
    const eligible =
      value.authorIsPrivate === false ||
      value.isPublic === true ||
      visibility === 'public' ||
      visibility === 'everyone';
    const title = String(value.text ?? value.caption ?? value.title ?? `Imported ${platform} post`);
    const mediaSize = String(value.size ?? value.mediaSize ?? 'Unknown size');

    return {
      id: String(value.id ?? value.postId ?? `${platform.toLowerCase()}-${index}`),
      platform,
      title: title.length > 100 ? `${title.slice(0, 97)}...` : title,
      size: mediaSize,
      eligible,
      selected: eligible,
    };
  });
}

function findRecords(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (!isRecord(value)) return [];
  for (const key of ['posts', 'data', 'items', 'records']) {
    if (Array.isArray(value[key])) return value[key];
  }
  return [];
}

function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
