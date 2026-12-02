import { useQuery } from '@tanstack/react-query';
import { router, Stack, useFocusEffect, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { inventoryApi, materialsApi } from '@/api/endpoints';
import { QuantityDialog } from '@/components/dialogs';
import { ErrorState, ListSkeleton } from '@/components/feedback';
import { ListGroup, ListRow, Screen, StatCard, StatGrid } from '@/components/layout';
import { AppText, StatusBadge, AppButton, AppCard, IconButton, KeyValue, SectionHeader } from '@/components/primitives';
import { useApiMutation, useConfirm, usePermissions } from '@/hooks/common';
import { useI18n } from '@/i18n/I18nProvider';
import { formatCurrency, formatNumber, toNumber } from '@/lib/format';
import { aggregateStock } from '@/lib/inventory';
import { stockState, stockStateLabel, stockStateTone } from '@/lib/labels';
import { formatQuantity, unitLabel } from '@/lib/units';
import { colors, spacing } from '@/theme/tokens';

export default function MaterialDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale } = useI18n();
  const { can } = usePermissions();
  const confirm = useConfirm();
  const isFocused = useIsFocused();
  const tr = (fr: string, en: string, ar: string) => (locale === 'ar' ? ar : locale === 'en' ? en : fr);
  const [editingRow, setEditingRow] = useState<{ warehouseId: string; name: string; quantity: number } | null>(null);

  const material = useQuery({
    queryKey: ['inventory', 'material', id],
    queryFn: () => materialsApi.get(id),
    refetchInterval: isFocused ? 30_000 : false,
    refetchIntervalInBackground: false,
  });
  // GET /api/materials/[id] only includes the latest inventory row; the inventory
  // list carries every warehouse row for this material.
  const allMaterials = useQuery({
    queryKey: ['inventory', 'materials', { all: true }],
    queryFn: () => inventoryApi.materials({}),
    refetchInterval: isFocused ? 30_000 : false,
    refetchIntervalInBackground: false,
  });

  useFocusEffect(
    useCallback(() => {
      void material.refetch();
      void allMaterials.refetch();
    }, [material, allMaterials]),
  );
  const rows = allMaterials.data?.find((m) => m.id === id)?.inventory ?? material.data?.inventory ?? [];
  // An empty "Sans dépôt" row carries no stock information; keep it for thresholds only.
  const visibleRows = rows.filter((r) => r.warehouseId || toNumber(r.quantity) !== 0);

  // Same "set quantity" operation as PATCH /api/inventory: replaces the stock
  // of this material in one warehouse.
  const setQuantity = useApiMutation({
    mutationFn: inventoryApi.setQuantity,
    invalidate: [['inventory']],
    successMessage: tr('Quantité mise à jour', 'Quantity updated', 'تم تحديث الكمية'),
    onSuccess: () => setEditingRow(null),
  });

  const remove = useApiMutation({
    mutationFn: () => materialsApi.remove(id),
    invalidate: [['inventory']],
    successMessage: t('common.success'),
    onSuccess: () => router.back(),
  });

  if (material.isLoading) {
    return (
      <Screen>
        <ListSkeleton rows={3} />
      </Screen>
    );
  }
  if (material.isError || !material.data) {
    return (
      <Screen>
        <ErrorState error={material.error} onRetry={() => material.refetch()} />
      </Screen>
    );
  }

  const m = material.data;
  const s = aggregateStock(rows);
  const state = stockState(s.quantity, s.minThreshold, s.maxThreshold);
  const unitPrice = toNumber(m.unitPrice);

  return (
    <Screen refreshing={material.isRefetching} onRefresh={() => {
      void material.refetch();
      void allMaterials.refetch();
    }}>
      <Stack.Screen options={{ title: m.name }} />
      <AppCard style={{ gap: spacing.sm }}>
        <StatusBadge label={stockStateLabel(t, state)} tone={stockStateTone(state)} />
        <AppText variant="heading">{m.name}</AppText>
        {m.description ? <AppText variant="small">{m.description}</AppText> : null}
      </AppCard>

      <StatGrid>
        <StatCard icon="cube-outline" label={t('inventory.availableStock')} value={formatQuantity(s.quantity, m.unit, locale)} tone={stockStateTone(state)} />
        <StatCard icon="cash-outline" label={t('inventory.stockValue')} value={formatCurrency(s.quantity * unitPrice, locale)} tone="violet" />
      </StatGrid>

      <AppCard style={{ gap: spacing.xs }}>
        <KeyValue label={t('inventory.category')} value={m.category ?? t('inventory.uncategorized')} />
        <KeyValue label={t('inventory.unit')} value={unitLabel(m.unit, locale)} />
        {m.barcode ? <KeyValue label={tr('QR code / code-barres', 'QR code / barcode', 'QR code / الباركود')} value={m.barcode} /> : null}
        <KeyValue label={t('inventory.unitPrice')} value={formatCurrency(unitPrice, locale)} />
        <KeyValue label={t('inventory.supplier')} value={m.supplier && m.supplier.isActive !== false ? m.supplier.name : t('inventory.noSupplier')} />
        <KeyValue label={t('inventory.minThreshold')} value={formatNumber(s.minThreshold, locale)} />
        <KeyValue label={t('inventory.maxStockLabel')} value={s.maxThreshold != null ? formatNumber(s.maxThreshold, locale) : '—'} />
      </AppCard>

      <View>
        <SectionHeader title={t('inventory.byWarehouse')} />
        <ListGroup>
          {visibleRows.length === 0 ? (
            <ListRow title={t('inventory.noMaterialsFound')} />
          ) : (
            visibleRows.map((r) => (
              <ListRow
                key={r.id}
                icon="business-outline"
                title={r.warehouse?.name ?? t('inventory.noWarehouse')}
                right={
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                    <AppText variant="bodyStrong">{formatQuantity(toNumber(r.quantity), m.unit, locale)}</AppText>
                    {can('manage_inventory') && r.warehouseId ? (
                      <IconButton
                        icon="create-outline"
                        color={colors.brand}
                        accessibilityLabel={`${tr('Modifier la quantité', 'Edit quantity', 'تعديل الكمية')} — ${r.warehouse?.name ?? ''}`}
                        onPress={() => setEditingRow({ warehouseId: r.warehouseId!, name: r.warehouse?.name ?? '', quantity: toNumber(r.quantity) })}
                      />
                    ) : null}
                  </View>
                }
              />
            ))
          )}
        </ListGroup>
      </View>

      {editingRow ? (
        <QuantityDialog
          key={editingRow.warehouseId}
          title={tr('Modifier la quantité', 'Edit quantity', 'تعديل الكمية')}
          message={`${m.name} — ${editingRow.name}`}
          label={`${tr('Nouvelle quantité', 'New quantity', 'الكمية الجديدة')} (${unitLabel(m.unit, locale)})`}
          initialValue={String(editingRow.quantity)}
          invalidMessage={tr('Saisissez une quantité de 0 ou plus.', 'Enter a quantity of 0 or more.', 'دخل كمية 0 أو أكثر.')}
          confirmLabel={t('common.save')}
          loading={setQuantity.isPending}
          onCancel={() => setEditingRow(null)}
          onConfirm={(quantity) => setQuantity.mutate({ material_id: id, warehouse_id: editingRow.warehouseId, quantity })}
        />
      ) : null}

      {can('manage_inventory') ? (
        <View style={{ gap: spacing.sm }}>
          <AppButton
            title={t('inventory.stockEntry')}
            icon="add-circle-outline"
            onPress={() => router.push({ pathname: '/inventory/operation', params: { mode: 'entry', materialId: id } })}
          />
          <AppButton
            title={t('inventory.stockTransfer')}
            icon="swap-horizontal-outline"
            variant="secondary"
            onPress={() => router.push({ pathname: '/inventory/operation', params: { mode: 'transfer', materialId: id } })}
          />
          <AppButton title={t('inventory.actionEdit')} icon="create-outline" variant="secondary" onPress={() => router.push({ pathname: '/materials/[id]/edit', params: { id } })} />
          <AppButton
            title={t('inventory.actionDelete')}
            icon="trash-outline"
            variant="danger"
            loading={remove.isPending}
            onPress={async () => {
              if (await confirm({ message: `${m.name}\n${t('common.deleteIrreversible')}` })) remove.mutate();
            }}
          />
        </View>
      ) : null}
    </Screen>
  );
}
