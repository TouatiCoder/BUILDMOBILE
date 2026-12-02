import { router, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import type { InventoryMaterial, Project, PurchaseOrder, StockMovementRow } from '@/api/types';
import { EmptyState, LoadingState } from '@/components/feedback';
import { ListGroup, ListRow } from '@/components/layout';
import { AppCard, AppText, IconTile, ProgressBar, SectionHeader, StatusBadge, type IconName } from '@/components/primitives';
import { useI18n } from '@/i18n/I18nProvider';
import { formatCurrency, formatDate, formatDateTime, toNumber } from '@/lib/format';
import { formatQuantity } from '@/lib/units';
import { aggregateStock } from '@/lib/inventory';
import {
  movementLabel,
  movementTone,
  orderStatusLabel,
  orderStatusTone,
  projectStatusLabel,
  projectStatusTone,
} from '@/lib/labels';
import { colors, radius, spacing, type Tone } from '@/theme/tokens';

/** Projects with any budget overrun are shown as dashboard alerts. */
export function overBudgetProjects(projects: Project[]): (Project & { overrunPct: number })[] {
  return projects
    .map((p) => {
      const budget = toNumber(p.totalBudget);
      const cost = toNumber(p.currentCost);
      return { ...p, overrunPct: budget > 0 ? (cost - budget) / budget : 0 };
    })
    .filter((p) => p.overrunPct > 0)
    .sort((a, b) => b.overrunPct - a.overrunPct);
}

/** Order statuses the backlog calls "open / in delivery". */
export const OPEN_ORDER_STATUSES = new Set(['pending', 'approved', 'ordered', 'partially_delivered']);

export function CostVsBudgetCard({ totalCost, totalBudget, onPress }: { totalCost: number; totalBudget: number; onPress?: () => void }) {
  const { t, locale } = useI18n();
  const pct = totalBudget > 0 ? Math.round((totalCost / totalBudget) * 100) : 0;
  const tone: Tone = pct > 100 ? 'danger' : pct > 85 ? 'warning' : 'success';
  return (
    <AppCard elevated onPress={onPress} accessibilityLabel={`${t('dashboard.costVsBudget')}: ${pct}%`} style={{ gap: spacing.md }}>
      <View style={styles.rowBetween}>
        <AppText variant="overline">{t('dashboard.costVsBudget').toUpperCase()}</AppText>
        <StatusBadge label={`${pct}%`} tone={tone} dot />
      </View>
      <AppText variant="display">{formatCurrency(totalCost, locale)}</AppText>
      <ProgressBar value={pct} tone={tone} height={10} />
      <View style={styles.rowBetween}>
        <AppText variant="caption">{t('project.budgetTotal')}</AppText>
        <AppText variant="label">{formatCurrency(totalBudget, locale)}</AppText>
      </View>
    </AppCard>
  );
}

export function QuickActions({ items }: { items: { icon: IconName; label: string; href: Href; tone?: Tone }[] }) {
  // On narrow phones (or with large system font) the icon goes above the label
  // so labels like "Transfert de stock" are never cut.
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 380 || fontScale > 1.15;
  return (
    <View style={styles.actions}>
      {items.map((a) => (
        <View key={a.label} style={styles.actionCell}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={a.label}
            onPress={() => router.push(a.href)}
            style={({ pressed }) => [styles.action, compact && styles.actionCompact, pressed && { opacity: 0.85 }]}>
            <IconTile icon={a.icon} tone={a.tone ?? 'brand'} size={compact ? 34 : 40} />
            <AppText variant="label" color={colors.text} numberOfLines={2} style={styles.actionLabel}>
              {a.label}
            </AppText>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

function Section({
  title,
  actionLabel,
  onAction,
  loading,
  children,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  loading?: boolean;
  children: ReactNode;
}) {
  return (
    <View>
      <SectionHeader title={title} actionLabel={actionLabel} onAction={onAction} />
      {loading ? <LoadingState rows={2} /> : children}
    </View>
  );
}

/** Shows the three most recently updated projects. Budget is intentionally not checked here. */
export function OverBudgetSection({ projects, loading }: { projects: Project[]; loading: boolean }) {
  const { t } = useI18n();
  const rows = [...projects]
    .sort((a, b) => String(b.updatedAt ?? b.createdAt ?? '').localeCompare(String(a.updatedAt ?? a.createdAt ?? '')))
    .slice(0, 3);
  return (
    <Section
      title={t('dashboard.recentProjects')}
      loading={loading}
      actionLabel={t('common.viewAll')}
      onAction={() => router.push('/projects')}>
      {rows.length === 0 ? (
        <AppCard style={styles.emptyNotice}>
          <View style={styles.okRow}>
            <IconTile icon="briefcase-outline" tone="info" size={36} />
            <AppText variant="small" style={{ flex: 1 }}>
              {t('project.noProjectFound')}
            </AppText>
          </View>
        </AppCard>
      ) : (
        <ListGroup>
          {rows.map((project) => (
            <ListRow
              key={project.id}
              icon="briefcase-outline"
              iconTone="info"
              title={project.name}
              subtitle={[project.clientName, project.city].filter(Boolean).join(' · ') || undefined}
              right={<StatusBadge label={projectStatusLabel(t, project.status)} tone={projectStatusTone(project.status)} />}
              onPress={() => router.push({ pathname: '/projects/[id]', params: { id: project.id } })}
            />
          ))}
        </ListGroup>
      )}
    </Section>
  );
}

/** Shows the three most recently updated inventory materials, regardless of stock thresholds. */
export function StockAlertsSection({ materials, loading }: { materials: InventoryMaterial[]; loading: boolean; limit?: number }) {
  const { t, locale } = useI18n();
  const rows = [...materials]
    .sort((a, b) => String(b.updatedAt ?? b.createdAt ?? '').localeCompare(String(a.updatedAt ?? a.createdAt ?? '')))
    .slice(0, 3);
  return (
    <Section
      title={t('dashboard.inventoryPreview')}
      loading={loading}
      actionLabel={t('common.viewAll')}
      onAction={() => router.push('/inventory')}>
      {rows.length === 0 ? (
        <AppCard>
          <View style={styles.okRow}>
            <IconTile icon="cube-outline" tone="info" size={36} />
            <AppText variant="small" style={{ flex: 1 }}>
              {t('inventory.noMaterialsFound')}
            </AppText>
          </View>
        </AppCard>
      ) : (
        <ListGroup>
          {rows.map((material) => {
            const stock = aggregateStock(material.inventory);
            return (
              <ListRow
                key={material.id}
                icon="cube-outline"
                iconTone="info"
                title={material.name}
                subtitle={`${t('common.stockLabel')}: ${formatQuantity(stock.quantity, material.unit, locale)}`}
                onPress={() => router.push({ pathname: '/materials/[id]', params: { id: material.id } })}
              />
            );
          })}
        </ListGroup>
      )}
    </Section>
  );
}

export function OrdersInProgressSection({ orders, loading }: { orders: PurchaseOrder[]; loading: boolean }) {
  const { t, locale } = useI18n();
  const rows = orders.filter((o) => OPEN_ORDER_STATUSES.has(o.status)).slice(0, 4);
  return (
    <Section title={t('dashboard.ordersInProgress')} loading={loading} actionLabel={t('common.viewAll')} onAction={() => router.push('/costs')}>
      {rows.length === 0 ? (
        <EmptyState icon="receipt-outline" title={t('dashboard.noOrdersInProgress')} />
      ) : (
        <ListGroup>
          {rows.map((o) => (
            <ListRow
              key={o.id}
              icon="receipt-outline"
              title={`${o.orderNumber} · ${o.supplier?.name ?? '—'}`}
              subtitle={`${t('costs.expectedDelivery')}: ${formatDate(o.expectedDelivery, locale)}`}
              meta={<StatusBadge label={orderStatusLabel(t, o.status)} tone={orderStatusTone(o.status)} />}
              right={<AppText variant="label">{formatCurrency(toNumber(o.totalAmount), locale)}</AppText>}
              onPress={() => router.push({ pathname: '/orders/[id]', params: { id: o.id } })}
            />
          ))}
        </ListGroup>
      )}
    </Section>
  );
}

export function MovementsSection({ movements, loading }: { movements: StockMovementRow[]; loading: boolean }) {
  const { t, locale } = useI18n();
  return (
    <Section title={t('inventory.stockMovements')} loading={loading} actionLabel={t('common.viewAll')} onAction={() => router.push('/inventory/movements')}>
      {movements.length === 0 ? (
        <EmptyState icon="swap-horizontal-outline" title={t('inventory.noRecentMovements')} />
      ) : (
        <ListGroup>
          {movements.map((m) => (
            <ListRow
              key={m.id}
              icon={m.movement_type === 'in' ? 'arrow-down-circle-outline' : m.movement_type === 'transfer' ? 'swap-horizontal-outline' : 'arrow-up-circle-outline'}
              iconTone={movementTone(m.movement_type)}
              title={m.material?.name ?? t('inventory.unknownMaterial')}
              subtitle={formatDateTime(m.movement_date, locale)}
              right={
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <AppText variant="label" color={colors.text}>{formatQuantity(Number(m.quantity), m.material?.unit, locale)}</AppText>
                  <StatusBadge label={movementLabel(t, m.movement_type)} tone={movementTone(m.movement_type)} />
                </View>
              }
            />
          ))}
        </ListGroup>
      )}
    </Section>
  );
}

export function ProjectsSection({ projects, loading, title }: { projects: Project[]; loading: boolean; title: string }) {
  const { t, locale } = useI18n();
  return (
    <Section title={title} loading={loading} actionLabel={t('common.viewAll')} onAction={() => router.push('/projects')}>
      {projects.length === 0 ? (
        <EmptyState icon="briefcase-outline" title={t('project.noProjectsYet')} />
      ) : (
        <ListGroup>
          {projects.map((p) => {
            const budget = toNumber(p.totalBudget);
            const usage = budget > 0 ? Math.round((toNumber(p.currentCost) / budget) * 100) : 0;
            return (
              <ListRow
                key={p.id}
                title={p.name}
                subtitle={[p.clientName, p.city].filter(Boolean).join(' · ') || undefined}
                meta={
                  <View style={{ gap: 6 }}>
                    <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flexWrap: 'wrap' }}>
                      <StatusBadge label={projectStatusLabel(t, p.status)} tone={projectStatusTone(p.status)} />
                      <AppText variant="caption">{formatCurrency(budget, locale)}</AppText>
                    </View>
                    <ProgressBar value={usage} tone={usage > 100 ? 'danger' : usage > 85 ? 'warning' : 'brand'} height={6} />
                  </View>
                }
                onPress={() => router.push({ pathname: '/projects/[id]', params: { id: p.id } })}
              />
            );
          })}
        </ListGroup>
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm, minWidth: 0 },
  okRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minWidth: 0 },
  emptyNotice: { paddingVertical: spacing.md, paddingHorizontal: spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -spacing.xs },
  actionCell: { width: '50%', padding: spacing.xs },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 64,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  actionCompact: { flexDirection: 'column', alignItems: 'flex-start', gap: spacing.sm },
  // flexShrink lets the label wrap on 2 lines instead of overflowing the card.
  actionLabel: { flexShrink: 1 },
});
