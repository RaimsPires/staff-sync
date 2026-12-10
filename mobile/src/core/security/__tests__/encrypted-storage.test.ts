import { createEncryptedStorage, type Cipher } from '../encrypted-storage';

function memory() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: async (k: string) => map.get(k) ?? null,
    setItem: async (k: string, v: string) => void map.set(k, v),
    removeItem: async (k: string) => void map.delete(k),
  };
}

// Reversible stand-in for AES: enough to check the wrapper, which never sees the key.
const cipher: Cipher = {
  encrypt: async (plain) => [...plain].reverse().join(''),
  decrypt: async (sealed) => {
    if (sealed.startsWith('!')) throw new Error('bad tag');
    return [...sealed].reverse().join('');
  },
};

describe('encrypted storage', () => {
  it('round-trips values but stores only ciphertext', async () => {
    const backing = memory();
    const store = createEncryptedStorage(backing, async () => cipher);
    await store.setItem('q', '{"note":"Émile late"}');
    expect(backing.map.get('q')).toMatch(/^enc1:/);
    expect(backing.map.get('q')).not.toContain('late');
    expect(await store.getItem('q')).toBe('{"note":"Émile late"}');
  });

  it('reads a value left in plain text by an older version, then rewrites it encrypted', async () => {
    const backing = memory();
    backing.map.set('q', '{"events":[]}');
    const store = createEncryptedStorage(backing, async () => cipher);
    expect(await store.getItem('q')).toBe('{"events":[]}');
    expect(backing.map.get('q')).toMatch(/^enc1:/);
  });

  it('drops a value it cannot decrypt instead of failing', async () => {
    const backing = memory();
    backing.map.set('q', 'enc1:!tampered');
    const store = createEncryptedStorage(backing, async () => cipher);
    expect(await store.getItem('q')).toBeNull();
    expect(backing.map.has('q')).toBe(false);
  });

  it('returns null when nothing is stored', async () => {
    expect(await createEncryptedStorage(memory(), async () => cipher).getItem('q')).toBeNull();
  });
});
