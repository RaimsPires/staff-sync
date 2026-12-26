import * as Sentry from '@sentry/react-native';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider, useTheme } from '@/core/theme/theme-provider';
import { spacing } from '@/core/theme/tokens';

import { Button } from './button';
import { EmptyState } from './empty-state';

type Props = { error: Error; retry: () => Promise<void> };

/** Shown instead of a blank screen when rendering throws. It replaces the root layout, so it brings its own providers. */
export function CrashScreen(props: Props) {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <Crash {...props} />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function Crash({ error, retry }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  useEffect(() => {
    Sentry.captureException(error); // does nothing when reporting is off
  }, [error]);
  return (
    <View style={[styles.wrap, { backgroundColor: colors.bg }]}>
      <EmptyState icon="alert-circle-outline" title={t('common.crashTitle')} body={t('common.crashBody')} />
      <Button label={t('common.retry')} onPress={() => void retry()} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'center', padding: spacing.xl },
});
