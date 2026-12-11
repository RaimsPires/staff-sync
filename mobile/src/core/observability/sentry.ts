import * as Sentry from '@sentry/react-native';

/**
 * Crash and error reporting (Sentry, or the local GlitchTip). Off unless EXPO_PUBLIC_SENTRY_DSN is set when the bundle
 * is built: without it Sentry.init is never called and the root component is not wrapped, so nothing is sent.
 */
const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;

export const sentryEnabled = Boolean(dsn);

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT ?? (__DEV__ ? 'development' : 'production'),
    tracesSampleRate: 0.1,
    sendDefaultPii: false,
  });
}

/** Wraps the root layout with Sentry's error boundary and touch tracking, only when reporting is on. */
type Root = Parameters<typeof Sentry.wrap>[0];

export function withSentry(Root: Root): Root {
  return dsn ? Sentry.wrap(Root) : Root;
}
