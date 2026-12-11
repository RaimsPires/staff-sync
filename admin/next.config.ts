import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { withSentryConfig } from "@sentry/nextjs/config";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The Playwright run (e2e/) builds into its own directory, so it never overwrites a normal build or a running `next dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

// Sentry's build step: no network unless asked. Source maps are uploaded only when SENTRY_AUTH_TOKEN (plus SENTRY_ORG,
// SENTRY_PROJECT and, for GlitchTip/self-hosted, SENTRY_URL) is set in the build environment; the SDK's build telemetry is off.
const uploadSourceMaps = Boolean(process.env.SENTRY_AUTH_TOKEN);

export default withSentryConfig(withNextIntl(nextConfig), {
  silent: !process.env.CI,
  telemetry: false,
  sourcemaps: { disable: !uploadSourceMaps },
});
