import * as Crypto from 'expo-crypto';
import Constants from 'expo-constants';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import { ARBITER_SERVERS, ArbiterClient, ArbiterError, type ArbiterServer } from '../core/arbiter';
import { DONATED_PLATFORMS, NOTICE_TEXT, NOTICE_VERSION } from '../core/consent';
import {
  authorKey,
  chunk,
  isEligible,
  toUploadItem,
  type AuthorStatus,
  type SightingUploadItem,
} from '../core/payload';
import { BLOCKED_SCREEN, PLATFORM_BY_PACKAGE, PRIVATE_LIBRARY_LABEL, SEARCH_BOX_ID } from '../core/platforms';
import { mergeSightings } from '../core/sightings';
import { parseInstagram } from '../core/instagram';
import { detectSurface } from '../core/surface';
import { parseYouTube } from '../core/youtube';
import { parseFacebook } from '../core/facebook';
import { parseInstagramOcr } from '../core/instagram-ocr';
import { attachLinks } from '../core/links';
import { isOcrSnapshot } from '../core/ocr';
import { parseXOcr } from '../core/x-ocr';
import { parseLinkedIn } from '../core/linkedin';
import { parseReddit } from '../core/reddit';
import { parseTruthSocial } from '../core/truthsocial';
import { parseTikTok } from '../core/tiktok';
import { parseX } from '../core/x';
import type { DonationPlatform, ParsedPost, Sighting, Snapshot } from '../core/types';
import { feedObserver, type ObserverStatus } from '../native/feedObserver';
import { deleteJson, donationKey, loadJson, saveJson } from './storage';

type Connection =
  | { mode: 'demo' }
  | { mode: 'arbiter'; server: ArbiterServer; keyId: string; displayName: string; teamName: string | null };

type Settings = {
  installId: string;
  connection: Connection | null;
  consent: { noticeVersion: string; acceptedAt: number; consentId?: string } | null;
};

export type DonationSummary = {
  sent: number;
  notPublic: number;
  unknown: number;
  rejected: number;
  /** Demo mode only: what would have been sent. */
  preview?: SightingUploadItem[];
};

/** Blocked screens keep no content here either: nothing to show or share. */
export type DebugSnapshot = { snapshot: Snapshot; posts: ParsedPost[]; blocked: boolean };

type DonationState = {
  ready: boolean;
  observerAvailable: boolean;
  status: ObserverStatus | null;
  sightings: Sighting[];
  settings: Settings;
  consentCurrent: boolean;
  recentSnapshots: DebugSnapshot[];
  error: string | null;
  clearError(): void;
  refresh(): Promise<void>;
  setCollecting(collecting: boolean): Promise<void>;
  openAccessibilitySettings(): Promise<void>;
  openAppDetails(): Promise<void>;
  openBatterySettings(): Promise<void>;
  toggleExcluded(key: string): void;
  deleteEverythingLocal(): Promise<void>;
  connect(server: ArbiterServer, code: string): Promise<void>;
  enableDemoMode(): Promise<void>;
  disconnect(): Promise<void>;
  acceptConsent(): Promise<void>;
  donate(): Promise<DonationSummary>;
  withdraw(): Promise<void>;
};

const SIGHTINGS_FILE = 'sightings.json';
const SETTINGS_FILE = 'settings.json';
const STATUS_POLL_MS = 3_000;
const MAX_BATCHES_PER_PASS = 20;
const DEBUG_SNAPSHOTS = 5;

const DonationContext = createContext<DonationState | null>(null);

export function useDonation(): DonationState {
  const value = useContext(DonationContext);
  if (!value) throw new Error('useDonation must be used inside DonationProvider.');
  return value;
}

export function DonationProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<ObserverStatus | null>(null);
  const [sightings, setSightingsState] = useState<Sighting[]>([]);
  const [settings, setSettingsState] = useState<Settings>({
    installId: '',
    connection: null,
    consent: null,
  });
  const [recentSnapshots, setRecentSnapshots] = useState<DebugSnapshot[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Refs hold the latest values for async work that outlives a render.
  const sightingsRef = useRef<Sighting[]>([]);
  const settingsRef = useRef(settings);
  const processingRef = useRef(false);

  const setSightings = useCallback(async (next: Sighting[]) => {
    sightingsRef.current = next;
    setSightingsState(next);
    await saveJson(SIGHTINGS_FILE, next);
  }, []);

  const setSettings = useCallback(async (next: Settings) => {
    settingsRef.current = next;
    setSettingsState(next);
    await saveJson(SETTINGS_FILE, next);
  }, []);

  const processSnapshots = useCallback(async () => {
    if (!feedObserver || processingRef.current) return;
    processingRef.current = true;
    try {
      for (let pass = 0; pass < MAX_BATCHES_PER_PASS; pass += 1) {
        const batch = await feedObserver.readBatch();
        if (!batch) break;
        const posts: ParsedPost[] = [];
        const debug: DebugSnapshot[] = [];
        for (const line of batch.lines) {
          const snapshot = parseLine(line);
          if (!snapshot) continue;
          const platform = PLATFORM_BY_PACKAGE[snapshot.app];
          if (!platform) continue;
          const blocked =
            BLOCKED_SCREEN.test(snapshot.screen) ||
            snapshot.nodes.some(
              (node) =>
                (!!node.id && SEARCH_BOX_ID.test(node.id)) || PRIVATE_LIBRARY_LABEL.test(node.t ?? node.d ?? ''),
            );
          const parsed = blocked ? [] : parseFor(platform, snapshot);
          attachLinks(parsed, snapshot.nodes);
          const surface = detectSurface(snapshot);
          if (surface) for (const post of parsed) post.surface ??= surface;
          posts.push(...parsed);
          debug.push({ snapshot: blocked ? { ...snapshot, nodes: [] } : snapshot, posts: parsed, blocked });
        }
        // Save before acknowledging: a crash in between re-reads the batch,
        // and merging is idempotent enough (it only bumps timesSeen).
        await setSightings(mergeSightings(sightingsRef.current, posts));
        await feedObserver.acknowledgeBatch(batch.id);
        if (debug.length) {
          setRecentSnapshots((current) => [...debug.reverse(), ...current].slice(0, DEBUG_SNAPSHOTS));
        }
      }
    } catch (cause) {
      setError(messageOf(cause, 'Could not read the feed snapshots.'));
    } finally {
      processingRef.current = false;
    }
  }, [setSightings]);

  const refresh = useCallback(async () => {
    if (!feedObserver) return;
    try {
      const next = await feedObserver.getStatus();
      setStatus(next);
      if (next.pendingSnapshots > 0) await processSnapshots();
    } catch (cause) {
      setError(messageOf(cause, 'Could not read the feed observer status.'));
    }
  }, [processSnapshots]);

  useEffect(() => {
    void (async () => {
      const storedSettings = await loadJson<Settings | null>(SETTINGS_FILE, null);
      const initial: Settings = storedSettings ?? {
        installId: Crypto.randomUUID(),
        connection: null,
        consent: null,
      };
      if (!storedSettings) await saveJson(SETTINGS_FILE, initial);
      settingsRef.current = initial;
      setSettingsState(initial);
      const storedSightings = await loadJson<Sighting[]>(SIGHTINGS_FILE, []);
      sightingsRef.current = storedSightings;
      setSightingsState(storedSightings);
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (!ready || !feedObserver) return;
    const first = setTimeout(() => void refresh(), 0);
    let interval: ReturnType<typeof setInterval> | null = setInterval(() => void refresh(), STATUS_POLL_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refresh();
        interval ??= setInterval(() => void refresh(), STATUS_POLL_MS);
      } else if (interval) {
        clearInterval(interval);
        interval = null;
      }
    });
    return () => {
      clearTimeout(first);
      if (interval) clearInterval(interval);
      subscription.remove();
    };
  }, [ready, refresh]);

  const client = useCallback(async () => {
    const connection = settingsRef.current.connection;
    if (connection?.mode !== 'arbiter') throw new Error('Connect to Arbiter first.');
    const key = await donationKey.get();
    if (!key) throw new Error('The donation key is missing. Reconnect to Arbiter.');
    return new ArbiterClient(ARBITER_SERVERS[connection.server], key);
  }, []);

  const value = useMemo<DonationState>(
    () => ({
      ready,
      observerAvailable: !!feedObserver,
      status,
      sightings,
      settings,
      consentCurrent: settings.consent?.noticeVersion === NOTICE_VERSION,
      recentSnapshots,
      error,
      clearError: () => setError(null),
      refresh,

      async setCollecting(collecting) {
        if (!feedObserver) return;
        await feedObserver.setCollecting(collecting);
        await refresh();
      },

      async openAccessibilitySettings() {
        await feedObserver?.openAccessibilitySettings();
      },

      async openAppDetails() {
        await feedObserver?.openAppDetails();
      },

      async openBatterySettings() {
        await feedObserver?.openBatterySettings();
      },

      toggleExcluded(key) {
        const next = sightingsRef.current.map((sighting) => {
          if (sighting.key !== key) return sighting;
          if (sighting.status === 'local') return { ...sighting, status: 'excluded' as const };
          if (sighting.status === 'excluded') return { ...sighting, status: 'local' as const };
          return sighting;
        });
        void setSightings(next);
      },

      async deleteEverythingLocal() {
        if (feedObserver) {
          await feedObserver.setCollecting(false);
          await feedObserver.clearSnapshots();
        }
        deleteJson(SIGHTINGS_FILE);
        sightingsRef.current = [];
        setSightingsState([]);
        setRecentSnapshots([]);
        await refresh();
      },

      async connect(server, code) {
        const result = await ArbiterClient.pair(ARBITER_SERVERS[server], {
          code: code.trim().toUpperCase(),
          installId: settingsRef.current.installId,
          appVersion: Constants.expoConfig?.version ?? '0.0.0',
        });
        await donationKey.set(result.key);
        await setSettings({
          ...settingsRef.current,
          connection: {
            mode: 'arbiter',
            server,
            keyId: result.keyId,
            displayName: result.account.displayName,
            teamName: result.account.teamName,
          },
          // A consent is recorded per account, so a new connection asks again.
          consent: null,
        });
      },

      async enableDemoMode() {
        await donationKey.clear();
        await setSettings({ ...settingsRef.current, connection: { mode: 'demo' }, consent: null });
      },

      async disconnect() {
        await donationKey.clear();
        await setSettings({ ...settingsRef.current, connection: null, consent: null });
      },

      async acceptConsent() {
        let consentId: string | undefined;
        if (settingsRef.current.connection?.mode === 'arbiter') {
          const noticeSha256 = await Crypto.digestStringAsync(
            Crypto.CryptoDigestAlgorithm.SHA256,
            NOTICE_TEXT,
          );
          const result = await (await client()).recordConsent({
            noticeVersion: NOTICE_VERSION,
            noticeSha256,
            platforms: DONATED_PLATFORMS,
          });
          consentId = result.consentId;
        }
        await setSettings({
          ...settingsRef.current,
          consent: { noticeVersion: NOTICE_VERSION, acceptedAt: Date.now(), consentId },
        });
      },

      async donate() {
        const connection = settingsRef.current.connection;
        if (!connection) throw new Error('Connect to Arbiter first.');
        if (settingsRef.current.consent?.noticeVersion !== NOTICE_VERSION) {
          throw new Error('Accept the donation notice first.');
        }
        // Only platforms Arbiter accepts; others (YouTube for now) stay on the phone.
        const candidates = sightingsRef.current.filter(
          (sighting) => sighting.status === 'local' && DONATED_PLATFORMS.includes(sighting.platform),
        );
        if (connection.mode === 'demo') {
          return {
            sent: 0,
            notPublic: 0,
            unknown: candidates.length,
            rejected: 0,
            preview: candidates.slice(0, 3).map(toUploadItem),
          };
        }
        return donateToArbiter(await client(), candidates, (updates) =>
          setSightings(
            sightingsRef.current.map((sighting) => {
              const update = updates.get(sighting.key);
              return update ? { ...sighting, ...update } : sighting;
            }),
          ),
        );
      },

      async withdraw() {
        await (await client()).withdraw();
        const next = sightingsRef.current.map((sighting) =>
          sighting.status === 'uploaded' ? { ...sighting, status: 'excluded' as const } : sighting,
        );
        await setSightings(next);
      },
    }),
    [ready, status, sightings, settings, recentSnapshots, error, refresh, setSightings, setSettings, client],
  );

  return <DonationContext.Provider value={value}>{children}</DonationContext.Provider>;
}

type SightingUpdate = Pick<Sighting, 'status' | 'rejectedReason'>;

async function donateToArbiter(
  api: ArbiterClient,
  candidates: Sighting[],
  settle: (updates: Map<string, SightingUpdate>) => Promise<void>,
): Promise<DonationSummary> {
    // 1. Ask Arbiter which authors are public. Unknown stays local and is
    //    asked again next time; reported-private stays on the device for good.
    const authors = new Map<string, AuthorStatus>();
    for (const platform of DONATED_PLATFORMS) {
      const handles = [
        ...new Set(
          candidates
            .filter((sighting) => sighting.platform === platform)
            .map((sighting) => sighting.authorHandle.toLowerCase()),
        ),
      ];
      for (const group of chunk(handles, 100)) {
        for (const author of await api.resolveAuthors(platform, group)) {
          authors.set(authorKey(platform, author.handle), { authorIsPrivate: author.authorIsPrivate });
        }
      }
    }

    const statusByKey = new Map<string, SightingUpdate>();
    const eligible: Sighting[] = [];
    let notPublic = 0;
    let unknown = 0;
    for (const sighting of candidates) {
      const author = authors.get(authorKey(sighting.platform, sighting.authorHandle));
      if (isEligible(sighting, author)) {
        eligible.push(sighting);
      } else if (author?.authorIsPrivate === true) {
        statusByKey.set(sighting.key, { status: 'not_public' });
        notPublic += 1;
      } else {
        unknown += 1;
      }
    }

    // 2. Send the eligible sightings.
    let sent = 0;
    let rejected = 0;
    try {
      for (const group of chunk(eligible, 100)) {
        const results = await api.uploadSightings(Crypto.randomUUID(), group.map(toUploadItem));
        for (const result of results) {
          if (result.status === 'rejected') {
            statusByKey.set(result.itemId, { status: 'rejected', rejectedReason: result.reason });
            rejected += 1;
          } else {
            statusByKey.set(result.itemId, { status: 'uploaded' });
            sent += 1;
          }
        }
      }
    } finally {
      // Record what was settled even if a later group failed.
      await settle(statusByKey);
    }
    return { sent, notPublic, unknown, rejected };
}

function parseLine(line: string): Snapshot | null {
  try {
    const value = JSON.parse(line) as Snapshot;
    return value && value.v === 1 && Array.isArray(value.nodes) ? value : null;
  } catch {
    return null;
  }
}

export function messageOf(cause: unknown, fallback: string): string {
  if (cause instanceof ArbiterError) return cause.message;
  if (cause instanceof Error && cause.message) return cause.message;
  return fallback;
}

/** Each platform's parser. */
function parseFor(platform: DonationPlatform, snapshot: Snapshot): ParsedPost[] {
  // iOS snapshots are recognised text, not an accessibility tree: their own parsers.
  if (isOcrSnapshot(snapshot)) {
    if (platform === 'x') return parseXOcr(snapshot);
    if (platform === 'instagram') return parseInstagramOcr(snapshot);
    return [];
  }
  switch (platform) {
    case 'youtube':
      return parseYouTube(snapshot);
    case 'instagram':
      return parseInstagram(snapshot);
    case 'facebook':
      return parseFacebook(snapshot);
    case 'tiktok':
      return parseTikTok(snapshot);
    case 'linkedin':
      return parseLinkedIn(snapshot);
    case 'reddit':
      return parseReddit(snapshot);
    case 'truthsocial':
      return parseTruthSocial(snapshot);
    case 'x':
      return parseX(snapshot);
  }
}
