import type { DonationPlatform } from './types';
import type { AuthorStatus, SightingUploadItem } from './payload';

/**
 * Arbiter API client. Pair, me, consent and withdraw are the routes the
 * browser extension already uses (guide § A4). The two `mobile/` routes are
 * PROPOSED in docs/mobile-api-proposal.md and do not exist on Arbiter yet;
 * until they do, calls to them fail with `not_enabled`.
 */
export const ARBITER_SERVERS = {
  production: 'https://arbiter.simppl.org',
  // 10.0.2.2 is the host machine as seen from the Android emulator.
  localDev: 'http://10.0.2.2:3000',
} as const;

export type ArbiterServer = keyof typeof ARBITER_SERVERS;

export class ArbiterError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export type PairResult = {
  key: string;
  keyId: string;
  account: { displayName: string; teamName: string | null };
};

export type SightingResult = {
  itemId: string;
  status: 'accepted' | 'exists' | 'rejected';
  reason?: string;
};

type RequestOptions = { key?: string; secrets?: string[] };

export class ArbiterClient {
  private readonly baseUrl: string;
  private readonly key?: string;

  constructor(baseUrl: string, key?: string) {
    this.baseUrl = baseUrl;
    this.key = key;
  }

  static async pair(
    baseUrl: string,
    body: { code: string; installId: string; appVersion: string },
  ): Promise<PairResult> {
    return new ArbiterClient(baseUrl).request<PairResult>(
      'POST',
      '/api/v1/donations/pair',
      {
        code: body.code,
        installId: body.installId,
        // The pairing route was written for the extension; the server must
        // accept this client type (see the proposal doc).
        extensionVersion: body.appVersion,
        browser: 'android-app',
      },
      { secrets: [body.code] },
    );
  }

  me() {
    return this.request<{ keyId: string; account: { displayName: string; teamName: string | null } }>(
      'GET',
      '/api/v1/donations/me',
    );
  }

  recordConsent(body: { noticeVersion: string; noticeSha256: string; platforms: DonationPlatform[] }) {
    return this.request<{ consentId: string }>('POST', '/api/v1/donations/consent', {
      noticeVersion: body.noticeVersion,
      noticeSha256: body.noticeSha256,
      language: 'en',
      scopes: { platforms: body.platforms, automaticUpload: false, mobileFeedObserver: true },
    });
  }

  /** PROPOSED. Arbiter looks the authors up with its own collectors and stores nothing. */
  async resolveAuthors(platform: DonationPlatform, handles: string[]) {
    const result = await this.request<{ authors: ({ handle: string } & AuthorStatus)[] }>(
      'POST',
      '/api/v1/donations/mobile/authors',
      { platform, handles },
    );
    return result.authors;
  }

  /** PROPOSED. Only items whose authors resolveAuthors reported public. */
  async uploadSightings(batchId: string, items: SightingUploadItem[]) {
    const result = await this.request<{ items: SightingResult[] }>(
      'POST',
      '/api/v1/donations/mobile/sightings',
      { batchId, items },
    );
    return result.items;
  }

  withdraw() {
    return this.request<{ withdrawalId: string }>('POST', '/api/v1/donations/withdraw', { scope: 'all' });
  }

  private async request<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    options: RequestOptions = {},
  ): Promise<T> {
    const secrets = [this.key, ...(options.secrets ?? [])].filter((value): value is string => !!value);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: {
          Accept: 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(this.key ? { Authorization: `Bearer ${this.key}` } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
    } catch {
      throw new ArbiterError('network', 'Could not reach Arbiter. Check your connection.', 0);
    } finally {
      clearTimeout(timeout);
    }

    const payload = await response.json().catch(() => null);
    if (response.ok) return payload as T;

    const envelope = (payload as { error?: { code?: string; message?: string } } | null)?.error;
    const code =
      response.status === 404 && path.includes('/mobile/')
        ? 'not_enabled'
        : envelope?.code ?? `http_${response.status}`;
    const message =
      code === 'not_enabled'
        ? 'Arbiter has not enabled mobile donations yet.'
        : response.status === 401
          ? 'Arbiter no longer accepts this connection. Reconnect.'
          : scrub(envelope?.message ?? `Arbiter answered ${response.status}.`, secrets);
    throw new ArbiterError(code, message, response.status);
  }
}

/** Never show or store the key or pairing code, even if a server echoes them. */
export function scrub(message: string, secrets: string[]): string {
  return secrets.reduce((text, secret) => text.split(secret).join('[hidden]'), message).slice(0, 300);
}

const REQUEST_TIMEOUT_MS = 60_000;
