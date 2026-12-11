// Expo's default Metro config, plus Sentry's serializer (adds debug ids so uploaded source maps match the bundle).
// Nothing is uploaded from here; uploads only happen in release native builds with SENTRY_AUTH_TOKEN set.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

module.exports = getSentryExpoConfig(__dirname);
