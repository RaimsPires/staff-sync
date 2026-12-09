// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/*', '.expo/*', 'ios/*'] },
  {
    // React Compiler style checks from eslint-plugin-react-hooks. They flag patterns that work today (resetting state
    // when a prop changes, reading the clock while rendering); kept as warnings so they show without blocking.
    rules: { 'react-hooks/set-state-in-effect': 'warn', 'react-hooks/purity': 'warn' },
  },
]);
