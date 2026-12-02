import { PROJECT_STATUSES } from '@/lib/labels';
import { translate } from '@/i18n/translate';

// Keys built at runtime (`common.${toolType}Label`) are invisible to the type
// checker: a missing one shows the raw English code ("mesh", "formwork").
const KEYS = [
  ...['concrete', 'steel', 'formwork', 'mesh'].map((type) => `common.${type}Label`),
  ...['safety', 'daily', 'quality', 'equipment', 'general'].map((type) => `common.checklistsType_${type}`),
  ...PROJECT_STATUSES.map((status) => `project.${status}`),
];

describe.each(['fr', 'en', 'ar'] as const)('runtime labels in %s', (locale) => {
  it.each(KEYS)('%s is translated', (key) => {
    const label = translate(locale, key, undefined, '__missing__');
    expect(label).not.toBe('__missing__');
    // No silent fallback to French in the other languages.
    if (locale === 'ar') expect(label).toMatch(/[؀-ۿ]/);
  });
});

it('names every calculator in French', () => {
  const names = ['concrete', 'steel', 'formwork', 'mesh'].map((type) => translate('fr', `common.${type}Label`));
  expect(names).toEqual(['Béton', 'Acier', 'Coffrage', 'Treillis soudé']);
});
