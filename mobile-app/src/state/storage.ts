import { File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';

// App files live in the app's private storage. Android backup is switched off
// in app.json (allowBackup: false) so they are never copied to the cloud.

export async function loadJson<T>(name: string, fallback: T): Promise<T> {
  const file = new File(Paths.document, name);
  if (!file.exists) return fallback;
  try {
    return JSON.parse(await file.text()) as T;
  } catch {
    return fallback;
  }
}

export async function saveJson(name: string, value: unknown): Promise<void> {
  const file = new File(Paths.document, name);
  if (!file.exists) file.create();
  await file.write(JSON.stringify(value));
}

export function deleteJson(name: string): void {
  const file = new File(Paths.document, name);
  if (file.exists) file.delete();
}

const KEY_NAME = 'arbiter_donation_key';

export const donationKey = {
  get: () => SecureStore.getItemAsync(KEY_NAME),
  set: (key: string) => SecureStore.setItemAsync(KEY_NAME, key),
  clear: () => SecureStore.deleteItemAsync(KEY_NAME),
};
