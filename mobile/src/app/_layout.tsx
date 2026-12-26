import '@/core/i18n';
import { withSentry } from '@/core/observability/sentry';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useUpdateRequired } from '@/core/update-required';
import { useSession } from '@/core/session/session-store';
import { startLanguageSync } from '@/core/session/sync-language';
import { useSettings } from '@/core/settings/settings-store';
import { ThemeProvider, useTheme } from '@/core/theme/theme-provider';
import { EmptyState, Screen, Splash, ToastProvider } from '@/ui';
import { CrashScreen } from '@/ui/crash-screen';

/** expo-router shows this instead of the app when rendering throws. */
export { CrashScreen as ErrorBoundary };

void SplashScreen.preventAutoHideAsync();

/** Route groups are unlocked by app state: onboarding → auth → company → setup → app. */
function RootStack() {
  const { colors, isDark } = useTheme();
  const hydrated = useSettings((s) => s.hydrated);
  const onboardingDone = useSettings((s) => s.onboardingDone);
  const status = useSession((s) => s.status);
  const restore = useSession((s) => s.restore);
  const updateRequired = useUpdateRequired((s) => s.required);
  const { t } = useTranslation();

  useEffect(() => {
    void restore();
  }, [restore]);

  useEffect(() => startLanguageSync(), []);

  const ready = hydrated && status !== 'restoring';
  // Hand over from the native splash to the in-app one immediately; it stays until hydration finishes.
  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

  if (!ready) return <Splash />;
  if (updateRequired) {
    return (
      <Screen>
        <EmptyState icon="cloud-download-outline" title={t('common.updateTitle')} body={t('common.updateBody')} />
      </Screen>
    );
  }

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Protected guard={!onboardingDone}>
          <Stack.Screen name="(onboarding)" />
        </Stack.Protected>
        <Stack.Protected guard={onboardingDone && status === 'signed_out'}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={status === 'needs_company'}>
          <Stack.Screen name="(company)" />
        </Stack.Protected>
        <Stack.Protected guard={status === 'needs_setup'}>
          <Stack.Screen name="(setup)" />
        </Stack.Protected>
        <Stack.Protected guard={status === 'signed_in'}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
      </Stack>
    </>
  );
}

function RootLayout() {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } }),
  );

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <ToastProvider>
              <RootStack />
            </ToastProvider>
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

export default withSentry(RootLayout);
