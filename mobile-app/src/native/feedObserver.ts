import { requireOptionalNativeModule } from 'expo';
import { NativeModules, Platform } from 'react-native';

/**
 * Mirrors FeedObserverModule.getStatus: plugins/feed-observer on Android,
 * modules/feed-observer-ios on iOS. On iOS "service" means the screen
 * broadcast to Arbiter is running, and battery is always unrestricted.
 */
export type ObserverStatus = {
  serviceEnabled: boolean;
  serviceConnected: boolean;
  collecting: boolean;
  /** Exempt from battery optimisation, so the phone will not stop it in the background. */
  batteryUnrestricted: boolean;
  pendingSnapshots: number;
  blockedScreens: number;
  droppedBecauseFull: number;
  lastCaptureAt: number;
  lastApp: string | null;
};

export type SnapshotBatch = { id: string; lines: string[] };

type Bridge = {
  getStatus(): Promise<ObserverStatus>;
  setCollecting(collecting: boolean): Promise<void>;
  openAccessibilitySettings(): Promise<void>;
  openAppDetails(): Promise<void>;
  openBatterySettings(): Promise<void>;
  readBatch(): Promise<SnapshotBatch | null>;
  acknowledgeBatch(id: string): Promise<boolean>;
  clearSnapshots(): Promise<void>;
};

const bridge: Bridge | undefined =
  Platform.OS === 'android'
    ? (NativeModules.FeedObserver as Bridge | undefined)
    : Platform.OS === 'ios'
      ? (requireOptionalNativeModule<Bridge>('FeedObserver') ?? undefined)
      : undefined;

/**
 * The feed observer: Android's accessibility service, or iOS's screen
 * broadcast. Null where it is unavailable: web, and Expo Go (which cannot
 * load custom native code).
 */
export const feedObserver = bridge ?? null;
