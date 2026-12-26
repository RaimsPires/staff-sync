import { startLanguageSync } from '../sync-language';

const mockSave = jest.fn(async (_lang: string) => undefined);
jest.mock('@/data', () => ({ repos: { profile: { saveLanguage: (lang: string) => mockSave(lang) } } }));
jest.mock('../session-store', () => {
  const { create } = jest.requireActual('zustand');
  return { useSession: create(() => ({ user: null })) };
});
jest.mock('@/core/settings/settings-store', () => {
  const { create } = jest.requireActual('zustand');
  return { useSettings: create(() => ({ language: null, hydrated: true })) };
});
jest.mock('@/core/i18n', () => ({ detectDeviceLanguage: () => 'en' }));

const { useSession } = jest.requireMock('../session-store');
const { useSettings } = jest.requireMock('@/core/settings/settings-store');
const settle = () => new Promise((r) => setTimeout(r, 0));

describe('language sync', () => {
  let stop: () => void;
  beforeEach(() => {
    mockSave.mockClear();
    useSession.setState({ user: null });
    useSettings.setState({ language: null });
    stop = startLanguageSync();
  });
  afterEach(() => stop());

  it('saves the language after sign-in and on each change, once', async () => {
    expect(mockSave).not.toHaveBeenCalled();
    useSession.setState({ user: { id: 'u1' } });
    useSession.setState({ user: { id: 'u1' } });
    await settle();
    useSettings.setState({ language: 'fr' });
    await settle();
    expect(mockSave.mock.calls).toEqual([['en'], ['fr']]);
  });

  it('saves again for the next person to sign in', async () => {
    useSession.setState({ user: { id: 'u1' } });
    useSession.setState({ user: null });
    useSession.setState({ user: { id: 'u2' } });
    await settle();
    expect(mockSave.mock.calls).toEqual([['en'], ['en']]);
  });

  it('retries after a failed save', async () => {
    mockSave.mockRejectedValueOnce(new Error('offline'));
    useSession.setState({ user: { id: 'u1' } });
    await settle();
    useSession.setState({ user: { id: 'u1' } });
    await settle();
    expect(mockSave).toHaveBeenCalledTimes(2);
  });
});
