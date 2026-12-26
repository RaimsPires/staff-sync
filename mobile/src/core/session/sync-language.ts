import { repos } from '@/data';
import { detectDeviceLanguage } from '@/core/i18n';
import { useSettings } from '@/core/settings/settings-store';

import { useSession } from './session-store';

/** The server writes pushes and e-mails in the language on the account, so keep it equal to the app's. */
export function startLanguageSync(): () => void {
  let saved: string | null = null;

  const sync = () => {
    const user = useSession.getState().user;
    const { language, hydrated } = useSettings.getState();
    if (!user) {
      saved = null;
      return;
    }
    if (!hydrated) return;
    const lang = language ?? detectDeviceLanguage();
    const next = `${user.id}:${lang}`;
    if (next === saved) return;
    saved = next;
    // A failed save is tried again at the next session or settings change.
    repos.profile.saveLanguage(lang).catch(() => {
      if (saved === next) saved = null;
    });
  };

  const stops = [useSession.subscribe(sync), useSettings.subscribe(sync)];
  sync();
  return () => stops.forEach((stop) => stop());
}
