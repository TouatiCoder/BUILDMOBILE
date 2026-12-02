import type { Locale } from '@/i18n/locale';

import { formatNumber } from './format';

type Forms = { one: string; many: string };

/**
 * Unit codes stored by the material form -> text shown to the user. Same wording
 * as the website (lib/utils/units.ts). Only the display is translated: the code
 * stays what is saved and sent to the API.
 */
const UNIT_NAMES: Record<string, Record<Locale, Forms>> = {
  unit: { fr: { one: 'unité', many: 'unités' }, en: { one: 'unit', many: 'units' }, ar: { one: 'وحدة', many: 'وحدات' } },
  bag: { fr: { one: 'sac', many: 'sacs' }, en: { one: 'bag', many: 'bags' }, ar: { one: 'كيس', many: 'أكياس' } },
  pallet: { fr: { one: 'palette', many: 'palettes' }, en: { one: 'pallet', many: 'pallets' }, ar: { one: 'منصة نقالة', many: 'منصات نقالة' } },
  ton: { fr: { one: 'tonne', many: 'tonnes' }, en: { one: 'ton', many: 'tons' }, ar: { one: 'طن', many: 'طن' } },
  kg: { fr: { one: 'kg', many: 'kg' }, en: { one: 'kg', many: 'kg' }, ar: { one: 'كغ', many: 'كغ' } },
  m3: { fr: { one: 'm³', many: 'm³' }, en: { one: 'm³', many: 'm³' }, ar: { one: 'م³', many: 'م³' } },
  m2: { fr: { one: 'm²', many: 'm²' }, en: { one: 'm²', many: 'm²' }, ar: { one: 'م²', many: 'م²' } },
  m: { fr: { one: 'm', many: 'm' }, en: { one: 'm', many: 'm' }, ar: { one: 'م', many: 'م' } },
};

/** Units typed by the user ("rouleau", "Sac de 35 kg") are shown as written. */
export function unitLabel(unit: string | null | undefined, locale: Locale, quantity = 1): string {
  const raw = unit?.trim() ?? '';
  const code = raw.toLowerCase().replace('³', '3').replace('²', '2');
  const forms = Object.prototype.hasOwnProperty.call(UNIT_NAMES, code) ? UNIT_NAMES[code][locale] : undefined;
  if (!forms) return raw;
  // French keeps the singular below 2 (0 sac, 1,5 sac); the others only for 1.
  const size = Math.abs(quantity);
  const singular = locale === 'fr' ? size < 2 : size === 1;
  return singular ? forms.one : forms.many;
}

/** "31 sacs", "1 unité", "1 950,9 kg". */
export function formatQuantity(quantity: number, unit: string | null | undefined, locale: Locale): string {
  return `${formatNumber(quantity, locale)} ${unitLabel(unit, locale, quantity)}`.trim();
}
