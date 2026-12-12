import { render, screen } from '@testing-library/react-native';

import { RadioRow } from '../radio-row';

jest.mock('@/core/theme/theme-provider', () => ({
  useTheme: () => ({ colors: new Proxy({}, { get: () => '#000' }) }),
}));

describe('RadioRow', () => {
  it('exposes its label as the accessible name', async () => {
    await render(<RadioRow label="Français" selected={false} onPress={() => {}} />);
    expect(screen.getByRole('radio', { name: 'Français' }).props.accessibilityLabel).toBe('Français');
  });
});
