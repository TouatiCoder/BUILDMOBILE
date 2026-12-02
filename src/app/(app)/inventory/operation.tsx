import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { inventoryApi, warehousesApi } from '@/api/endpoints';
import { BarcodeScanner } from '@/components/BarcodeScanner';
import { ErrorState, ListSkeleton } from '@/components/feedback';
import { ChipGroup, SelectField, AppInput, type Option } from '@/components/fields';
import { Screen } from '@/components/layout';
import { AppButton, AppCard, AppText, IconButton } from '@/components/primitives';
import { useApiMutation } from '@/hooks/common';
import { useI18n } from '@/i18n/I18nProvider';
import { parseDecimalInput, toNumber } from '@/lib/format';
import { formatQuantity, unitLabel } from '@/lib/units';
import { colors, spacing } from '@/theme/tokens';

type Mode = 'entry' | 'transfer';

/** Source value for stock that is not linked to any warehouse ("Sans dépôt"). */
const UNASSIGNED = '__unassigned__';

/**
 * Stock entry and warehouse-to-warehouse transfer, the two operations of
 * POST /api/inventory used by the website's /inventory/entry/new and
 * /stock/consumption/new pages. Stock checks happen server-side in a transaction.
 */
export default function InventoryOperationScreen() {
  const params = useLocalSearchParams<{ mode?: string; materialId?: string }>();
  const { t, locale } = useI18n();
  const tr = (fr: string, en: string, ar: string) => (locale === 'ar' ? ar : locale === 'en' ? en : fr);
  const [scanning, setScanning] = useState(false);
  const [mode, setMode] = useState<Mode>(params.mode === 'transfer' ? 'transfer' : 'entry');
  const [materialId, setMaterialId] = useState<string | null>(params.materialId ?? null);
  const [warehouseId, setWarehouseId] = useState<string | null>(null);
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [destinationId, setDestinationId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const materials = useQuery({ queryKey: ['inventory', 'materials', { all: true }], queryFn: () => inventoryApi.materials({}) });
  const warehouses = useQuery({ queryKey: ['warehouses'], queryFn: warehousesApi.list });

  const onDone = () => router.back();
  const entry = useApiMutation({ mutationFn: inventoryApi.entry, invalidate: [['inventory']], successMessage: t('inventory.entrySaved'), onSuccess: onDone });
  const transfer = useApiMutation({ mutationFn: inventoryApi.transfer, invalidate: [['inventory']], successMessage: t('inventory.transferSaved'), onSuccess: onDone });
  const assign = useApiMutation({ mutationFn: inventoryApi.assignUnassigned, invalidate: [['inventory']], successMessage: t('inventory.transferSaved'), onSuccess: onDone });

  const selectedMaterial = (materials.data ?? []).find((m) => m.id === materialId);
  const materialOptions: Option[] = (materials.data ?? []).map((m) => ({ value: m.id, label: m.name, description: unitLabel(m.unit, locale) }));
  const sourceStockByWarehouse = useMemo(() => {
    const stock = new Map<string, number>();
    // Rows without a warehouse ("Sans dépôt") are grouped under UNASSIGNED so
    // they can be moved into a real warehouse.
    for (const row of selectedMaterial?.inventory ?? []) {
      if (row.id.endsWith(':aggregate')) continue;
      const key = row.warehouseId ?? UNASSIGNED;
      stock.set(key, (stock.get(key) ?? 0) + toNumber(row.quantity));
    }
    return stock;
  }, [selectedMaterial]);
  const positiveSourceWarehouses = useMemo(
    () => [...sourceStockByWarehouse.entries()].filter(([, stock]) => stock > 0),
    [sourceStockByWarehouse],
  );
  const warehouseOptions: Option[] = (warehouses.data ?? []).map((w) => {
    const stock = sourceStockByWarehouse.get(w.id);
    return {
      value: w.id,
      label: w.name,
      description: mode === 'transfer' && stock !== undefined
        ? `${t('common.stockLabel')}: ${formatQuantity(stock, selectedMaterial?.unit, locale)}`
        : w.location ?? undefined,
    };
  });

  const unassignedStock = sourceStockByWarehouse.get(UNASSIGNED) ?? 0;
  const sourceOptions: Option[] = [
    ...warehouseOptions.filter((w) => (sourceStockByWarehouse.get(w.value) ?? 0) > 0),
    ...(unassignedStock > 0
      ? [{ value: UNASSIGNED, label: t('inventory.noWarehouse'), description: `${t('common.stockLabel')}: ${formatQuantity(unassignedStock, selectedMaterial?.unit, locale)}` }]
      : []),
  ];

  // Pre-select the source holding the most stock (a warehouse or "Sans dépôt").
  // The user can still pick another source that has stock.
  useEffect(() => {
    if (mode !== 'transfer') return;
    const best = [...positiveSourceWarehouses].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    setSourceId(best);
    setDestinationId((current) => (current && current === best ? null : current));
    setQuantity('');
    setErrors({});
  }, [materialId, mode, positiveSourceWarehouses]);

  const submit = () => {
    const next: Record<string, string> = {};
    const qty = parseDecimalInput(quantity);
    if (!materialId) next.material = t('inventory.materialRequiredError');
    if (qty === null || !Number.isFinite(qty) || qty <= 0) next.quantity = t('inventory.quantityPositiveError');
    if (mode === 'entry' && !warehouseId) next.warehouse = t('inventory.warehouseRequiredError');
    if (mode === 'transfer') {
      if (!sourceId) next.source = t('inventory.sourceWarehouseRequiredError');
      if (!destinationId) next.destination = t('inventory.destinationWarehouseRequiredError');
      if (sourceId && destinationId && sourceId === destinationId) next.destination = t('inventory.destinationWarehouseRequiredError');
      const sourceStock = sourceId ? sourceStockByWarehouse.get(sourceId) : undefined;
      if (sourceId && sourceStock !== undefined && qty !== null && qty > sourceStock) {
        const available = formatQuantity(sourceStock, selectedMaterial?.unit, locale);
        next.quantity = tr(
          `Stock insuffisant. Disponible dans le dépôt source : ${available}.`,
          `Not enough stock. Available in the source warehouse: ${available}.`,
          `المخزون غير كافٍ. المتوفر في المستودع المصدر: ${available}.`,
        );
      }
    }
    setErrors(next);
    if (Object.keys(next).length > 0 || !materialId || qty === null) return;
    if (mode === 'entry' && warehouseId) {
      entry.mutate({ material_id: materialId, warehouse_id: warehouseId, quantity: qty, notes: notes.trim() });
    } else if (mode === 'transfer' && sourceId === UNASSIGNED && destinationId) {
      assign.mutate({ material_id: materialId, destination_warehouse_id: destinationId, quantity: qty, notes: notes.trim() });
    } else if (mode === 'transfer' && sourceId && destinationId) {
      transfer.mutate({ material_id: materialId, source_warehouse_id: sourceId, destination_warehouse_id: destinationId, quantity: qty, notes: notes.trim() });
    }
  };

  const title = mode === 'entry' ? t('inventory.newStockEntryTitle') : t('inventory.newStockTransferTitle');
  const pending = entry.isPending || transfer.isPending || assign.isPending;

  if (materials.isLoading || warehouses.isLoading) {
    return (
      <Screen>
        <Stack.Screen options={{ title }} />
        <ListSkeleton rows={2} />
      </Screen>
    );
  }
  if (materials.isError || warehouses.isError) {
    return (
      <Screen>
        <Stack.Screen options={{ title }} />
        <ErrorState error={materials.error ?? warehouses.error} onRetry={() => { void materials.refetch(); void warehouses.refetch(); }} />
      </Screen>
    );
  }

  return (
    <Screen
      keyboard
      footer={<AppButton title={mode === 'entry' ? t('common.save') : t('inventory.saveTransfer')} onPress={submit} loading={pending} disabled={pending} />}>
      <Stack.Screen options={{ title }} />
      <ChipGroup<Mode>
        value={mode}
        onChange={setMode}
        options={[
          { value: 'entry', label: t('inventory.stockEntry') },
          { value: 'transfer', label: t('inventory.stockTransfer') },
        ]}
      />
      <AppCard style={{ gap: spacing.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <SelectField
              label={t('inventory.materials')}
              required
              value={materialId}
              options={materialOptions}
              onChange={setMaterialId}
              placeholder={t('inventory.selectMaterialPlaceholder')}
              error={errors.material}
              searchable
            />
          </View>
          <View style={{ paddingTop: 30 }}>
            <IconButton
              icon="scan-outline"
              color={colors.brand}
              accessibilityLabel={tr('Scanner le matériau', 'Scan the material', 'سكاني المادة')}
              onPress={() => setScanning(true)}
            />
          </View>
        </View>
        {mode === 'entry' ? (
          <SelectField
            label={t('inventory.destinationWarehouse')}
            required
            value={warehouseId}
            options={warehouseOptions}
            onChange={setWarehouseId}
            error={errors.warehouse}
          />
        ) : (
          <>
            {selectedMaterial && sourceOptions.length === 0 ? (
              <AppText variant="small" color="warning">{t('inventory.sourceStockUnavailableWarning')}</AppText>
            ) : null}
            <SelectField
              label={t('inventory.sourceWarehouse')}
              required
              value={sourceId}
              options={sourceOptions}
              onChange={(value) => { setSourceId(value); setQuantity(''); setErrors({}); }}
              placeholder={t('inventory.selectSourceWarehouse')}
              error={errors.source}
            />
            <SelectField
              label={t('inventory.destinationWarehouse')}
              required
              value={destinationId}
              options={warehouseOptions.filter((w) => w.value !== sourceId)}
              onChange={(value) => { setDestinationId(value); setErrors({}); }}
              placeholder={t('inventory.selectDestinationWarehouse')}
              error={errors.destination}
            />
          </>
        )}
        <AppInput
          label={`${t('inventory.quantity')}${selectedMaterial ? ` (${unitLabel(selectedMaterial.unit, locale)})` : ''}`}
          required
          value={quantity}
          onChangeText={setQuantity}
          keyboardType="decimal-pad"
          error={errors.quantity}
        />
        <AppInput label={t('inventory.notesOptional')} value={notes} onChangeText={setNotes} multiline />
      </AppCard>
      {scanning ? (
        <BarcodeScanner
          title={tr('Scanner le matériau', 'Scan the material', 'سكاني المادة')}
          onClose={() => setScanning(false)}
          onScanned={(code) => {
            setScanning(false);
            const found = (materials.data ?? []).find((m) => m.barcode === code);
            if (found) {
              setMaterialId(found.id);
              setErrors((current) => ({ ...current, material: '' }));
            } else {
              setErrors((current) => ({
                ...current,
                material: tr(`Aucun matériau avec le code ${code}.`, `No material has the code ${code}.`, `ما كاين حتى مادة بالكود ${code}.`),
              }));
            }
          }}
        />
      ) : null}
    </Screen>
  );
}
