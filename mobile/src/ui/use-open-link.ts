import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking } from 'react-native';

import { useToast } from './toast';

/** Opens a URL; if the OS cannot open it, says so in a toast instead of failing silently. */
export function useOpenLink(): (url: string) => Promise<void> {
  const { t } = useTranslation();
  const { show } = useToast();
  return useCallback(
    async (url: string) => {
      try {
        await Linking.openURL(url);
      } catch {
        show(t('common.linkFailed'));
      }
    },
    [show, t],
  );
}
