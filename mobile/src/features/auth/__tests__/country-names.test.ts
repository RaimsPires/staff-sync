describe('country names without Intl.DisplayNames (Hermes)', () => {
  const original = Intl.DisplayNames;
  beforeAll(() => {
    // @ts-expect-error simulate an engine without DisplayNames
    delete Intl.DisplayNames;
  });
  afterAll(() => {
    Object.defineProperty(Intl, 'DisplayNames', { value: original, configurable: true, writable: true });
  });

  it('lists names, not ISO codes, in English and French, and the search filters', () => {
    jest.isolateModules(() => {
      const { listCountries, norm, searchByName } = require('../phone') as typeof import('../phone');
      const en = listCountries('en');
      expect(en.find((c) => c.code === 'CM')?.name).toBe('Cameroon');
      expect(en.find((c) => c.code === 'CI')?.name).toBe("Côte d’Ivoire");
      expect(listCountries('fr').find((c) => c.code === 'DE')?.name).toBe('Allemagne');
      const hits = searchByName(en, norm('came')).map((c) => c.code);
      expect(hits).toContain('CM');
      expect(hits.length).toBeLessThan(5);
      expect(en.every((c) => c.name.length > 2)).toBe(true);
    });
  });
});
