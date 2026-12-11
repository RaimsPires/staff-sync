import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // The Playwright run's own build (NEXT_DIST_DIR) and its output.
    ".next-e2e/**",
    ".next-e2e-sentry/**",
    "test-results/**",
    "playwright-report/**",
  ]),
]);

export default eslintConfig;
