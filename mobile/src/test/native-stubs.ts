/** Stubs for the native modules that `@/ui` pulls in. Import first in a test that renders a whole screen. */
/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories cannot use imports */
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }));
jest.mock('react-native-maps', () => ({}));
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  const builder = { duration: () => builder };
  return {
    __esModule: true,
    default: { View },
    Easing: { out: () => 0, in: () => 0, inOut: () => 0, cubic: 0, ease: 0 },
    FadeInDown: builder,
    FadeOutDown: builder,
    runOnJS: (fn: unknown) => fn,
    useAnimatedStyle: () => ({}),
    useSharedValue: (value: unknown) => ({ value }),
    withTiming: (value: unknown) => value,
  };
});
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-native-community/netinfo', () => require('@react-native-community/netinfo/jest/netinfo-mock'));
