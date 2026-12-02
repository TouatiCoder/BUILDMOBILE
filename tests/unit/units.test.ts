import { formatQuantity, unitLabel } from '@/lib/units';

const plain = (text: string) => text.replace(/\u00A0/g, ' ');

it('translates the stored unit codes', () => {
  expect(['unit', 'bag', 'pallet', 'ton', 'kg', 'm3', 'm2', 'm'].map((u) => unitLabel(u, 'fr'))).toEqual([
    'unité', 'sac', 'palette', 'tonne', 'kg', 'm³', 'm²', 'm',
  ]);
  expect(unitLabel('bag', 'ar')).toBe('كيس');
  expect(unitLabel('m³', 'fr')).toBe('m³');
});

it('agrees with the quantity', () => {
  expect(formatQuantity(31, 'bag', 'fr')).toBe('31 sacs');
  expect(formatQuantity(1, 'bag', 'fr')).toBe('1 sac');
  expect(formatQuantity(0, 'unit', 'fr')).toBe('0 unité');
  expect(formatQuantity(0, 'unit', 'en')).toBe('0 units');
  expect(plain(formatQuantity(1950.9, 'kg', 'fr'))).toBe('1 950,9 kg');
});

it('shows units typed by the user as written', () => {
  expect(formatQuantity(35, 'rouleau', 'fr')).toBe('35 rouleau');
  expect(formatQuantity(101, 'Sac de 35 kg', 'fr')).toBe('101 Sac de 35 kg');
  expect(formatQuantity(5, null, 'fr')).toBe('5');
});
