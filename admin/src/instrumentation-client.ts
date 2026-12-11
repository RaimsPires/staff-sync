// Browser error reporting (Sentry, or the local GlitchTip). Off unless NEXT_PUBLIC_SENTRY_DSN is set at build time:
// without it Sentry.init is never called, so nothing is loaded into the page's network traffic.
import * as Sentry from "@sentry/nextjs";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
    tracesSampleRate: 0.1,
  });
}

export const onRouterTransitionStart = dsn ? Sentry.captureRouterTransitionStart : undefined;
