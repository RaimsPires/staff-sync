import { AESEncryptionKey, AESKeySize, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';
import type { StateStorage } from 'zustand/middleware';

import { secureStorage } from './secure-storage';

/** Turns text into an opaque string and back. */
export type Cipher = { encrypt(plain: string): Promise<string>; decrypt(sealed: string): Promise<string> };

/** The only storage calls the encrypted wrapper needs (AsyncStorage fits). */
type Backing = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

const PREFIX = 'enc1:';

/**
 * A zustand persist storage that keeps values encrypted at rest.
 * A value written by an older version in plain text is still read once, then rewritten encrypted.
 * A value that cannot be decrypted (key gone, data tampered with) is dropped rather than crashing the app.
 */
export function createEncryptedStorage(backing: Backing, cipher: () => Promise<Cipher>): StateStorage {
  return {
    async getItem(name) {
      const raw = await backing.getItem(name);
      if (raw === null) return null;
      if (!raw.startsWith(PREFIX)) {
        await backing.setItem(name, PREFIX + (await (await cipher()).encrypt(raw)));
        return raw;
      }
      try {
        return await (await cipher()).decrypt(raw.slice(PREFIX.length));
      } catch {
        await backing.removeItem(name);
        return null;
      }
    },
    async setItem(name, value) {
      await backing.setItem(name, PREFIX + (await (await cipher()).encrypt(value)));
    },
    removeItem: (name) => backing.removeItem(name),
  };
}

/** AES-256-GCM with a random key kept in the Keychain/Keystore (this device only, never backed up). */
export function keychainCipher(keyName: string): { cipher: () => Promise<Cipher>; forgetKey: () => Promise<void> } {
  let pending: Promise<Cipher> | null = null;

  async function load(): Promise<Cipher> {
    const stored = await secureStorage.get(keyName);
    let key: AESEncryptionKey;
    if (stored) {
      key = await AESEncryptionKey.import(stored, 'base64');
    } else {
      key = await AESEncryptionKey.generate(AESKeySize.AES256);
      await secureStorage.set(keyName, await key.encoded('base64'));
    }
    return {
      async encrypt(plain) {
        const sealed = await aesEncryptAsync(new TextEncoder().encode(plain), key);
        return sealed.combined('base64');
      },
      async decrypt(sealed) {
        const bytes = await aesDecryptAsync(AESSealedData.fromCombined(sealed), key);
        return new TextDecoder().decode(bytes);
      },
    };
  }

  return {
    cipher() {
      pending ??= load().catch((e: unknown) => {
        pending = null; // let the next call retry (e.g. Keychain locked right after boot)
        throw e;
      });
      return pending;
    },
    /** Deletes the key: anything still encrypted with it becomes unreadable. A new key is made on next use. */
    async forgetKey() {
      pending = null;
      await secureStorage.remove(keyName);
    },
  };
}
