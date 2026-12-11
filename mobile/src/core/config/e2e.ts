/**
 * Dev-only escape hatch for the Maestro e2e run on the iOS simulator, where every position is "simulated by
 * software" and the check flow would always stop at "Mock location detected". With
 * EXPO_PUBLIC_E2E_ALLOW_SIMULATED_LOCATION=1 in a development build only, the client gate lets a simulated position
 * through. The position still goes to the server with `mocked: true` (the record keeps its MOCK_LOCATION flag) and
 * the server's own rules still apply. Never honoured in a release build (`__DEV__` is false there).
 */
export function allowSimulatedLocation(
  dev: boolean = __DEV__,
  flag: string | undefined = process.env.EXPO_PUBLIC_E2E_ALLOW_SIMULATED_LOCATION,
): boolean {
  return dev === true && flag === '1';
}
