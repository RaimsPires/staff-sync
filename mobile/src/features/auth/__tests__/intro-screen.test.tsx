import '@/test/native-stubs';

import { render, screen } from '@testing-library/react-native';

import '@/core/i18n';

import { IntroScreen } from '../intro-screen';


describe('IntroScreen language step', () => {
  it('names each language card', async () => {
    await render(<IntroScreen />);
    expect(screen.getByRole('radio', { name: /^English\. / })).toBeTruthy();
    expect(screen.getByRole('radio', { name: /^Français\. / })).toBeTruthy();
  });
});
