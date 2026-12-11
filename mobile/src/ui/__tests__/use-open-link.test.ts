import { act, renderHook } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { useOpenLink } from '../use-open-link';

const mockShow = jest.fn();

jest.mock('../toast', () => ({ useToast: () => ({ show: mockShow }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

describe('useOpenLink', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    mockShow.mockClear();
  });

  it('shows a toast when the link cannot be opened', async () => {
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no handler'));
    const { result } = await renderHook(() => useOpenLink());
    await act(() => result.current('https://example.com/terms'));
    expect(mockShow).toHaveBeenCalledWith('common.linkFailed');
  });

  it('stays quiet when the link opens', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const { result } = await renderHook(() => useOpenLink());
    await act(() => result.current('https://example.com/terms'));
    expect(open).toHaveBeenCalledWith('https://example.com/terms');
    expect(mockShow).not.toHaveBeenCalled();
  });
});
