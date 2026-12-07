import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

export type NotificationCategory =
  | 'ingredient_price'
  | 'hpp_risk'
  | 'margin_risk'
  | 'test'
  | 'system';

export type NotificationSeverity = 'critical' | 'warning' | 'info';

export type SubscriptionPlatform = 'android' | 'ios' | 'desktop' | 'unknown';

export interface NotificationPreferenceRecord {
  userId: string;
  businessId: string;
  pushEnabled: boolean;
  priceAlertEnabled: boolean;
  hppRiskEnabled: boolean;
  marginRiskEnabled: boolean;
  cooldownHours: number;
  updatedAt: string;
}

export interface PushSubscriptionRecord {
  id: string;
  userId: string;
  businessId: string;
  endpoint: string;
  endpointHash: string;
  p256dh: string;
  authSecret: string;
  userAgent: string | null;
  platform: SubscriptionPlatform;
  isActive: boolean;
  failureCount: number;
  lastDeliveredAt: string | null;
  lastError: string | null;
  updatedAt: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  businessId: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  body: string;
  targetUrl: string;
  dedupKey: string;
  cooldownUntil: string | null;
  metadata: Record<string, unknown>;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface MonitoredBusinessSnapshot {
  businessId: string;
  userId: string;
  businessName: string;
  referenceRegionKey: string;
  referenceRegionName: string;
  priceAlertThresholdPct: number;
  targetMarginPct: number | null;
  preferences: NotificationPreferenceRecord;
  ingredients: Array<{
    id: string;
    name: string;
    baseUnit: 'kg' | 'l' | 'pcs';
    commodityId: string;
    commodityLabel: string | null;
    latestActualUnitPriceRp: number | null;
  }>;
  products: Array<{
    id: string;
    name: string;
    sellingPriceRp: number;
    pricingMode: 'portion' | 'batch';
    batchYield: number;
    extraProductionCostRp: number;
    targetMarginPct: number | null;
    recipeItems: Array<{
      ingredientId: string;
      quantity: number;
      unit: 'kg' | 'g' | 'l' | 'ml' | 'pcs';
    }>;
  }>;
}

export interface NotificationStore {
  getPreferences(userId: string, businessId: string): Promise<NotificationPreferenceRecord>;
  upsertPreferences(
    userId: string,
    businessId: string,
    patch: Partial<
      Pick<
        NotificationPreferenceRecord,
        'pushEnabled' | 'priceAlertEnabled' | 'hppRiskEnabled' | 'marginRiskEnabled' | 'cooldownHours'
      >
    >
  ): Promise<NotificationPreferenceRecord>;
  upsertSubscription(input: {
    userId: string;
    businessId: string;
    endpoint: string;
    endpointHash: string;
    p256dh: string;
    authSecret: string;
    userAgent: string | null;
    platform: SubscriptionPlatform;
  }): Promise<PushSubscriptionRecord>;
  deactivateSubscription(userId: string, endpointHash: string): Promise<number>;
  deactivateAllForUser(userId: string): Promise<number>;
  listActiveSubscriptions(userId: string, businessId?: string): Promise<PushSubscriptionRecord[]>;
  listNotifications(
    userId: string,
    businessId: string,
    limit?: number
  ): Promise<{ items: NotificationRecord[]; unreadCount: number }>;
  markRead(userId: string, notificationId: string): Promise<boolean>;
  markAllRead(userId: string, businessId: string): Promise<number>;
  hasActiveCooldown(
    businessId: string,
    category: NotificationCategory,
    nowIso: string
  ): Promise<boolean>;
  createNotificationIdempotent(input: {
    userId: string;
    businessId: string;
    category: NotificationCategory;
    severity: NotificationSeverity;
    title: string;
    body: string;
    targetUrl: string;
    dedupKey: string;
    cooldownUntil: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<{ notification: NotificationRecord; created: boolean }>;
  hasDeliveredToSubscription(notificationId: string, subscriptionId: string): Promise<boolean>;
  recordDeliveryAttempt(input: {
    notificationId: string;
    subscriptionId: string;
    userId: string;
    status: 'sent' | 'failed' | 'expired' | 'skipped';
    httpStatus?: number;
    errorCode?: string;
  }): Promise<void>;
  markSubscriptionExpired(subscriptionId: string, errorCode: string): Promise<void>;
  recordSubscriptionSuccess(subscriptionId: string): Promise<void>;
  recordSubscriptionFailure(subscriptionId: string, errorCode: string): Promise<void>;
  loadMonitoredBusinesses(): Promise<MonitoredBusinessSnapshot[]>;
}

function defaultPrefs(userId: string, businessId: string): NotificationPreferenceRecord {
  return {
    userId,
    businessId,
    pushEnabled: false,
    priceAlertEnabled: true,
    hppRiskEnabled: true,
    marginRiskEnabled: true,
    cooldownHours: 12,
    updatedAt: new Date().toISOString(),
  };
}

export class InMemoryNotificationStore implements NotificationStore {
  private readonly prefs = new Map<string, NotificationPreferenceRecord>();
  private readonly subs = new Map<string, PushSubscriptionRecord>();
  private readonly notifications = new Map<string, NotificationRecord>();
  private readonly deliveries = new Set<string>();
  public monitoredBusinesses: MonitoredBusinessSnapshot[] = [];

  private prefKey(userId: string, businessId: string) {
    return `${userId}:${businessId}`;
  }

  async getPreferences(userId: string, businessId: string): Promise<NotificationPreferenceRecord> {
    return this.prefs.get(this.prefKey(userId, businessId)) ?? defaultPrefs(userId, businessId);
  }

  async upsertPreferences(
    userId: string,
    businessId: string,
    patch: Partial<
      Pick<
        NotificationPreferenceRecord,
        'pushEnabled' | 'priceAlertEnabled' | 'hppRiskEnabled' | 'marginRiskEnabled' | 'cooldownHours'
      >
    >
  ): Promise<NotificationPreferenceRecord> {
    const current = await this.getPreferences(userId, businessId);
    const updated: NotificationPreferenceRecord = {
      ...current,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.prefs.set(this.prefKey(userId, businessId), updated);
    return updated;
  }

  async upsertSubscription(input: {
    userId: string;
    businessId: string;
    endpoint: string;
    endpointHash: string;
    p256dh: string;
    authSecret: string;
    userAgent: string | null;
    platform: SubscriptionPlatform;
  }): Promise<PushSubscriptionRecord> {
    // Shared-device isolation: deactivate any subscription on the same endpoint owned by another user!
    for (const [id, existing] of this.subs.entries()) {
      if (existing.endpointHash === input.endpointHash && existing.userId !== input.userId) {
        this.subs.set(id, { ...existing, isActive: false, updatedAt: new Date().toISOString() });
      }
    }

    for (const [id, existing] of this.subs.entries()) {
      if (existing.userId === input.userId && existing.endpointHash === input.endpointHash) {
        const updated: PushSubscriptionRecord = {
          ...existing,
          businessId: input.businessId,
          endpoint: input.endpoint,
          p256dh: input.p256dh,
          authSecret: input.authSecret,
          userAgent: input.userAgent,
          platform: input.platform,
          isActive: true,
          failureCount: 0,
          lastError: null,
          updatedAt: new Date().toISOString(),
        };
        this.subs.set(id, updated);
        return updated;
      }
    }

    const created: PushSubscriptionRecord = {
      id: crypto.randomUUID(),
      userId: input.userId,
      businessId: input.businessId,
      endpoint: input.endpoint,
      endpointHash: input.endpointHash,
      p256dh: input.p256dh,
      authSecret: input.authSecret,
      userAgent: input.userAgent,
      platform: input.platform,
      isActive: true,
      failureCount: 0,
      lastDeliveredAt: null,
      lastError: null,
      updatedAt: new Date().toISOString(),
    };
    this.subs.set(created.id, created);
    return created;
  }

  async deactivateSubscription(userId: string, endpointHash: string): Promise<number> {
    let count = 0;
    for (const [id, sub] of this.subs.entries()) {
      if (sub.userId === userId && sub.endpointHash === endpointHash && sub.isActive) {
        this.subs.set(id, { ...sub, isActive: false, updatedAt: new Date().toISOString() });
        count++;
      }
    }
    return count;
  }

  async deactivateAllForUser(userId: string): Promise<number> {
    let count = 0;
    for (const [id, sub] of this.subs.entries()) {
      if (sub.userId === userId && sub.isActive) {
        this.subs.set(id, { ...sub, isActive: false, updatedAt: new Date().toISOString() });
        count++;
      }
    }
    return count;
  }

  async listActiveSubscriptions(
    userId: string,
    businessId?: string
  ): Promise<PushSubscriptionRecord[]> {
    return Array.from(this.subs.values()).filter(
      (s) => s.userId === userId && s.isActive && (!businessId || s.businessId === businessId)
    );
  }

  async listNotifications(
    userId: string,
    businessId: string,
    limit = 30
  ): Promise<{ items: NotificationRecord[]; unreadCount: number }> {
    const owned = Array.from(this.notifications.values())
      .filter((n) => n.userId === userId && n.businessId === businessId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return {
      items: owned.slice(0, limit),
      unreadCount: owned.filter((n) => !n.isRead).length,
    };
  }

  async markRead(userId: string, notificationId: string): Promise<boolean> {
    const found = this.notifications.get(notificationId);
    if (!found || found.userId !== userId) return false;
    this.notifications.set(notificationId, {
      ...found,
      isRead: true,
      readAt: new Date().toISOString(),
    });
    return true;
  }

  async markAllRead(userId: string, businessId: string): Promise<number> {
    let count = 0;
    const nowIso = new Date().toISOString();
    for (const [id, n] of this.notifications.entries()) {
      if (n.userId === userId && n.businessId === businessId && !n.isRead) {
        this.notifications.set(id, { ...n, isRead: true, readAt: nowIso });
        count++;
      }
    }
    return count;
  }

  async hasActiveCooldown(
    businessId: string,
    category: NotificationCategory,
    nowIso: string
  ): Promise<boolean> {
    for (const n of this.notifications.values()) {
      if (
        n.businessId === businessId &&
        n.category === category &&
        n.cooldownUntil &&
        n.cooldownUntil > nowIso
      ) {
        return true;
      }
    }
    return false;
  }

  async createNotificationIdempotent(input: {
    userId: string;
    businessId: string;
    category: NotificationCategory;
    severity: NotificationSeverity;
    title: string;
    body: string;
    targetUrl: string;
    dedupKey: string;
    cooldownUntil: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<{ notification: NotificationRecord; created: boolean }> {
    for (const existing of this.notifications.values()) {
      if (existing.businessId === input.businessId && existing.dedupKey === input.dedupKey) {
        return { notification: existing, created: false };
      }
    }
    const created: NotificationRecord = {
      id: crypto.randomUUID(),
      userId: input.userId,
      businessId: input.businessId,
      category: input.category,
      severity: input.severity,
      title: input.title,
      body: input.body,
      targetUrl: input.targetUrl,
      dedupKey: input.dedupKey,
      cooldownUntil: input.cooldownUntil,
      metadata: input.metadata ?? {},
      isRead: false,
      readAt: null,
      createdAt: new Date().toISOString(),
    };
    this.notifications.set(created.id, created);
    return { notification: created, created: true };
  }

  async hasDeliveredToSubscription(notificationId: string, subscriptionId: string): Promise<boolean> {
    return this.deliveries.has(`${notificationId}:${subscriptionId}`);
  }

  async recordDeliveryAttempt(input: {
    notificationId: string;
    subscriptionId: string;
    userId: string;
    status: 'sent' | 'failed' | 'expired' | 'skipped';
    httpStatus?: number;
    errorCode?: string;
  }): Promise<void> {
    this.deliveries.add(`${input.notificationId}:${input.subscriptionId}`);
  }

  async markSubscriptionExpired(subscriptionId: string, errorCode: string): Promise<void> {
    const existing = this.subs.get(subscriptionId);
    if (!existing) return;
    this.subs.set(subscriptionId, {
      ...existing,
      isActive: false,
      lastError: errorCode,
      updatedAt: new Date().toISOString(),
    });
  }

  async recordSubscriptionSuccess(subscriptionId: string): Promise<void> {
    const existing = this.subs.get(subscriptionId);
    if (!existing) return;
    this.subs.set(subscriptionId, {
      ...existing,
      failureCount: 0,
      lastError: null,
      lastDeliveredAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }

  async recordSubscriptionFailure(subscriptionId: string, errorCode: string): Promise<void> {
    const existing = this.subs.get(subscriptionId);
    if (!existing) return;
    const nextFail = existing.failureCount + 1;
    this.subs.set(subscriptionId, {
      ...existing,
      failureCount: nextFail,
      isActive: nextFail >= 5 ? false : existing.isActive,
      lastError: errorCode,
      updatedAt: new Date().toISOString(),
    });
  }

  async loadMonitoredBusinesses(): Promise<MonitoredBusinessSnapshot[]> {
    return this.monitoredBusinesses;
  }
}

function toNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export class SupabaseNotificationStore implements NotificationStore {
  constructor(private readonly admin: SupabaseClient) {}

  async getPreferences(userId: string, businessId: string): Promise<NotificationPreferenceRecord> {
    const { data, error } = await this.admin
      .from('notification_preferences')
      .select('*')
      .eq('user_id', userId)
      .eq('business_id', businessId)
      .maybeSingle();

    if (error || !data) {
      return defaultPrefs(userId, businessId);
    }
    return {
      userId: String(data.user_id),
      businessId: String(data.business_id),
      pushEnabled: Boolean(data.push_enabled),
      priceAlertEnabled: Boolean(data.price_alert_enabled),
      hppRiskEnabled: Boolean(data.hpp_risk_enabled),
      marginRiskEnabled: Boolean(data.margin_risk_enabled),
      cooldownHours: Math.max(1, Math.round(toNum(data.cooldown_hours, 12))),
      updatedAt: String(data.updated_at),
    };
  }

  async upsertPreferences(
    userId: string,
    businessId: string,
    patch: Partial<
      Pick<
        NotificationPreferenceRecord,
        'pushEnabled' | 'priceAlertEnabled' | 'hppRiskEnabled' | 'marginRiskEnabled' | 'cooldownHours'
      >
    >
  ): Promise<NotificationPreferenceRecord> {
    const current = await this.getPreferences(userId, businessId);
    const next = {
      user_id: userId,
      business_id: businessId,
      push_enabled: patch.pushEnabled ?? current.pushEnabled,
      price_alert_enabled: patch.priceAlertEnabled ?? current.priceAlertEnabled,
      hpp_risk_enabled: patch.hppRiskEnabled ?? current.hppRiskEnabled,
      margin_risk_enabled: patch.marginRiskEnabled ?? current.marginRiskEnabled,
      cooldown_hours: patch.cooldownHours ?? current.cooldownHours,
    };

    const { data, error } = await this.admin
      .from('notification_preferences')
      .upsert(next, { onConflict: 'user_id,business_id' })
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(`Gagal menyimpan preferensi notifikasi (${error?.code ?? 'DB_ERROR'}).`);
    }

    return {
      userId: String(data.user_id),
      businessId: String(data.business_id),
      pushEnabled: Boolean(data.push_enabled),
      priceAlertEnabled: Boolean(data.price_alert_enabled),
      hppRiskEnabled: Boolean(data.hpp_risk_enabled),
      marginRiskEnabled: Boolean(data.margin_risk_enabled),
      cooldownHours: Math.max(1, Math.round(toNum(data.cooldown_hours, 12))),
      updatedAt: String(data.updated_at),
    };
  }

  async upsertSubscription(input: {
    userId: string;
    businessId: string;
    endpoint: string;
    endpointHash: string;
    p256dh: string;
    authSecret: string;
    userAgent: string | null;
    platform: SubscriptionPlatform;
  }): Promise<PushSubscriptionRecord> {
    // Prevent cross-account notification delivery on shared devices
    await this.admin
      .from('push_subscriptions')
      .update({ is_active: false, last_error: 'REBOUND_TO_NEW_ACCOUNT' })
      .eq('endpoint_hash', input.endpointHash)
      .neq('user_id', input.userId);

    const { data, error } = await this.admin
      .from('push_subscriptions')
      .upsert(
        {
          user_id: input.userId,
          business_id: input.businessId,
          endpoint: input.endpoint,
          endpoint_hash: input.endpointHash,
          p256dh: input.p256dh,
          auth_secret: input.authSecret,
          user_agent: input.userAgent?.slice(0, 200) ?? null,
          platform: input.platform,
          is_active: true,
          failure_count: 0,
          last_error: null,
        },
        { onConflict: 'user_id,endpoint_hash' }
      )
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(`Gagal mendaftarkan perangkat notifikasi (${error?.code ?? 'DB_ERROR'}).`);
    }

    return this.mapSub(data);
  }

  private mapSub(row: Record<string, unknown>): PushSubscriptionRecord {
    return {
      id: String(row.id),
      userId: String(row.user_id),
      businessId: String(row.business_id),
      endpoint: String(row.endpoint),
      endpointHash: String(row.endpoint_hash),
      p256dh: String(row.p256dh),
      authSecret: String(row.auth_secret),
      userAgent: row.user_agent ? String(row.user_agent) : null,
      platform: (row.platform as SubscriptionPlatform) || 'unknown',
      isActive: Boolean(row.is_active),
      failureCount: Math.max(0, Math.round(toNum(row.failure_count, 0))),
      lastDeliveredAt: row.last_delivered_at ? String(row.last_delivered_at) : null,
      lastError: row.last_error ? String(row.last_error) : null,
      updatedAt: String(row.updated_at),
    };
  }

  private mapNotif(row: Record<string, unknown>): NotificationRecord {
    return {
      id: String(row.id),
      userId: String(row.user_id),
      businessId: String(row.business_id),
      category: row.category as NotificationCategory,
      severity: row.severity as NotificationSeverity,
      title: String(row.title),
      body: String(row.body),
      targetUrl: String(row.target_url || '/app/risiko'),
      dedupKey: String(row.dedup_key),
      cooldownUntil: row.cooldown_until ? String(row.cooldown_until) : null,
      metadata: (row.metadata as Record<string, unknown>) ?? {},
      isRead: Boolean(row.is_read),
      readAt: row.read_at ? String(row.read_at) : null,
      createdAt: String(row.created_at),
    };
  }

  async deactivateSubscription(userId: string, endpointHash: string): Promise<number> {
    const { data, error } = await this.admin
      .from('push_subscriptions')
      .update({ is_active: false })
      .eq('user_id', userId)
      .eq('endpoint_hash', endpointHash)
      .eq('is_active', true)
      .select('id');
    if (error) return 0;
    return (data ?? []).length;
  }

  async deactivateAllForUser(userId: string): Promise<number> {
    const { data, error } = await this.admin
      .from('push_subscriptions')
      .update({ is_active: false })
      .eq('user_id', userId)
      .eq('is_active', true)
      .select('id');
    if (error) return 0;
    return (data ?? []).length;
  }

  async listActiveSubscriptions(
    userId: string,
    businessId?: string
  ): Promise<PushSubscriptionRecord[]> {
    let q = this.admin
      .from('push_subscriptions')
      .select('*')
      .eq('user_id', userId)
      .eq('is_active', true);
    if (businessId) q = q.eq('business_id', businessId);
    const { data, error } = await q;
    if (error || !data) return [];
    return data.map((r) => this.mapSub(r as Record<string, unknown>));
  }

  async listNotifications(
    userId: string,
    businessId: string,
    limit = 30
  ): Promise<{ items: NotificationRecord[]; unreadCount: number }> {
    const [listRes, unreadRes] = await Promise.all([
      this.admin
        .from('notifications')
        .select('*')
        .eq('user_id', userId)
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .limit(limit),
      this.admin
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('business_id', businessId)
        .eq('is_read', false),
    ]);

    const items = (listRes.data ?? []).map((r) => this.mapNotif(r as Record<string, unknown>));
    return {
      items,
      unreadCount: unreadRes.count ?? items.filter((n) => !n.isRead).length,
    };
  }

  async markRead(userId: string, notificationId: string): Promise<boolean> {
    const { data, error } = await this.admin
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('id', notificationId)
      .eq('user_id', userId)
      .select('id');
    return !error && (data ?? []).length > 0;
  }

  async markAllRead(userId: string, businessId: string): Promise<number> {
    const { data, error } = await this.admin
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('business_id', businessId)
      .eq('is_read', false)
      .select('id');
    if (error) return 0;
    return (data ?? []).length;
  }

  async hasActiveCooldown(
    businessId: string,
    category: NotificationCategory,
    nowIso: string
  ): Promise<boolean> {
    const { data, error } = await this.admin
      .from('notifications')
      .select('id')
      .eq('business_id', businessId)
      .eq('category', category)
      .gt('cooldown_until', nowIso)
      .limit(1);
    return !error && (data ?? []).length > 0;
  }

  async createNotificationIdempotent(input: {
    userId: string;
    businessId: string;
    category: NotificationCategory;
    severity: NotificationSeverity;
    title: string;
    body: string;
    targetUrl: string;
    dedupKey: string;
    cooldownUntil: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<{ notification: NotificationRecord; created: boolean }> {
    const { data: existing } = await this.admin
      .from('notifications')
      .select('*')
      .eq('business_id', input.businessId)
      .eq('dedup_key', input.dedupKey)
      .maybeSingle();

    if (existing) {
      return { notification: this.mapNotif(existing as Record<string, unknown>), created: false };
    }

    const { data, error } = await this.admin
      .from('notifications')
      .insert({
        user_id: input.userId,
        business_id: input.businessId,
        category: input.category,
        severity: input.severity,
        title: input.title.slice(0, 120),
        body: input.body.slice(0, 280),
        target_url: input.targetUrl.slice(0, 160),
        dedup_key: input.dedupKey.slice(0, 180),
        cooldown_until: input.cooldownUntil,
        metadata: input.metadata ?? {},
      })
      .select('*')
      .single();

    if (error || !data) {
      // Handle rare concurrent unique constraint race cleanly
      const { data: raceRow } = await this.admin
        .from('notifications')
        .select('*')
        .eq('business_id', input.businessId)
        .eq('dedup_key', input.dedupKey)
        .maybeSingle();
      if (raceRow) {
        return { notification: this.mapNotif(raceRow as Record<string, unknown>), created: false };
      }
      throw new Error(`Gagal membuat notifikasi (${error?.code ?? 'DB_ERROR'}).`);
    }

    return { notification: this.mapNotif(data as Record<string, unknown>), created: true };
  }

  async hasDeliveredToSubscription(notificationId: string, subscriptionId: string): Promise<boolean> {
    const { data, error } = await this.admin
      .from('notification_delivery_logs')
      .select('id')
      .eq('notification_id', notificationId)
      .eq('subscription_id', subscriptionId)
      .limit(1);
    return !error && (data ?? []).length > 0;
  }

  async recordDeliveryAttempt(input: {
    notificationId: string;
    subscriptionId: string;
    userId: string;
    status: 'sent' | 'failed' | 'expired' | 'skipped';
    httpStatus?: number;
    errorCode?: string;
  }): Promise<void> {
    await this.admin.from('notification_delivery_logs').upsert(
      {
        notification_id: input.notificationId,
        subscription_id: input.subscriptionId,
        user_id: input.userId,
        status: input.status,
        http_status: input.httpStatus ?? null,
        error_code: input.errorCode?.slice(0, 80) ?? null,
      },
      { onConflict: 'notification_id,subscription_id', ignoreDuplicates: true }
    );
  }

  async markSubscriptionExpired(subscriptionId: string, errorCode: string): Promise<void> {
    await this.admin
      .from('push_subscriptions')
      .update({ is_active: false, last_error: errorCode })
      .eq('id', subscriptionId);
  }

  async recordSubscriptionSuccess(subscriptionId: string): Promise<void> {
    await this.admin
      .from('push_subscriptions')
      .update({
        failure_count: 0,
        last_error: null,
        last_delivered_at: new Date().toISOString(),
      })
      .eq('id', subscriptionId);
  }

  async recordSubscriptionFailure(subscriptionId: string, errorCode: string): Promise<void> {
    const { data } = await this.admin
      .from('push_subscriptions')
      .select('failure_count')
      .eq('id', subscriptionId)
      .maybeSingle();
    const nextFail = toNum(data?.failure_count, 0) + 1;
    await this.admin
      .from('push_subscriptions')
      .update({
        failure_count: nextFail,
        is_active: nextFail >= 5 ? false : true,
        last_error: errorCode,
      })
      .eq('id', subscriptionId);
  }

  async loadMonitoredBusinesses(): Promise<MonitoredBusinessSnapshot[]> {
    // Batch load businesses with a configured reference region (zero N+1 queries!)
    const { data: bizRows, error: bizErr } = await this.admin
      .from('businesses')
      .select('id, owner_user_id, name, reference_region_key, reference_region_name')
      .not('reference_region_key', 'is', null);

    if (bizErr || !bizRows || bizRows.length === 0) return [];
    const bizIds = bizRows.map((b) => String(b.id));

    const [settingsRes, prefsRes, ingRes, priceRes, prodRes, recipeRes] = await Promise.all([
      this.admin
        .from('business_settings')
        .select('business_id, target_margin_pct, price_alert_threshold_pct')
        .in('business_id', bizIds),
      this.admin
        .from('notification_preferences')
        .select('*')
        .in('business_id', bizIds),
      this.admin
        .from('ingredients')
        .select('id, business_id, name, base_unit, commodity_id, commodity_label')
        .in('business_id', bizIds)
        .is('archived_at', null)
        .not('confirmed_at', 'is', null)
        .not('commodity_id', 'is', null),
      this.admin
        .from('ingredient_price_history')
        .select('business_id, ingredient_id, unit_price_per_base_rp, actual_date, recorded_at')
        .in('business_id', bizIds)
        .is('deleted_at', null)
        .order('actual_date', { ascending: false })
        .order('recorded_at', { ascending: false }),
      this.admin
        .from('products')
        .select(
          'id, business_id, name, selling_price_rp, pricing_mode, batch_yield, extra_production_cost_rp, target_margin_pct'
        )
        .in('business_id', bizIds)
        .is('archived_at', null),
      this.admin
        .from('recipe_items')
        .select('business_id, product_id, ingredient_id, quantity, unit')
        .in('business_id', bizIds),
    ]);

    const settingsByBiz = new Map<string, Record<string, unknown>>();
    for (const row of settingsRes.data ?? []) {
      settingsByBiz.set(String(row.business_id), row as Record<string, unknown>);
    }

    const prefsByBiz = new Map<string, NotificationPreferenceRecord>();
    for (const row of prefsRes.data ?? []) {
      const r = row as Record<string, unknown>;
      prefsByBiz.set(String(r.business_id), {
        userId: String(r.user_id),
        businessId: String(r.business_id),
        pushEnabled: Boolean(r.push_enabled),
        priceAlertEnabled: Boolean(r.price_alert_enabled),
        hppRiskEnabled: Boolean(r.hpp_risk_enabled),
        marginRiskEnabled: Boolean(r.margin_risk_enabled),
        cooldownHours: Math.max(1, Math.round(toNum(r.cooldown_hours, 12))),
        updatedAt: String(r.updated_at),
      });
    }

    const latestPriceByIng = new Map<string, number>();
    for (const row of priceRes.data ?? []) {
      const ingId = String(row.ingredient_id);
      if (!latestPriceByIng.has(ingId)) {
        const val = toNum(row.unit_price_per_base_rp, 0);
        if (val > 0) latestPriceByIng.set(ingId, val);
      }
    }

    const recipeByProd = new Map<
      string,
      Array<{ ingredientId: string; quantity: number; unit: 'kg' | 'g' | 'l' | 'ml' | 'pcs' }>
    >();
    for (const row of recipeRes.data ?? []) {
      const pid = String(row.product_id);
      const list = recipeByProd.get(pid) ?? [];
      list.push({
        ingredientId: String(row.ingredient_id),
        quantity: toNum(row.quantity, 0),
        unit: row.unit as 'kg' | 'g' | 'l' | 'ml' | 'pcs',
      });
      recipeByProd.set(pid, list);
    }

    const ingsByBiz = new Map<string, MonitoredBusinessSnapshot['ingredients']>();
    for (const row of ingRes.data ?? []) {
      const bid = String(row.business_id);
      const list = ingsByBiz.get(bid) ?? [];
      list.push({
        id: String(row.id),
        name: String(row.name),
        baseUnit: row.base_unit as 'kg' | 'l' | 'pcs',
        commodityId: String(row.commodity_id),
        commodityLabel: row.commodity_label ? String(row.commodity_label) : null,
        latestActualUnitPriceRp: latestPriceByIng.get(String(row.id)) ?? null,
      });
      ingsByBiz.set(bid, list);
    }

    const prodsByBiz = new Map<string, MonitoredBusinessSnapshot['products']>();
    for (const row of prodRes.data ?? []) {
      const bid = String(row.business_id);
      const pid = String(row.id);
      const list = prodsByBiz.get(bid) ?? [];
      list.push({
        id: pid,
        name: String(row.name),
        sellingPriceRp: toNum(row.selling_price_rp, 0),
        pricingMode: (row.pricing_mode as 'portion' | 'batch') || 'portion',
        batchYield: Math.max(1, Math.round(toNum(row.batch_yield, 1))),
        extraProductionCostRp: toNum(row.extra_production_cost_rp, 0),
        targetMarginPct: row.target_margin_pct != null ? toNum(row.target_margin_pct) : null,
        recipeItems: recipeByProd.get(pid) ?? [],
      });
      prodsByBiz.set(bid, list);
    }

    const out: MonitoredBusinessSnapshot[] = [];
    for (const b of bizRows) {
      const bid = String(b.id);
      const uid = String(b.owner_user_id);
      const ings = ingsByBiz.get(bid) ?? [];
      if (ings.length === 0) continue;
      const set = settingsByBiz.get(bid);
      out.push({
        businessId: bid,
        userId: uid,
        businessName: String(b.name),
        referenceRegionKey: String(b.reference_region_key),
        referenceRegionName: String(b.reference_region_name || b.reference_region_key),
        priceAlertThresholdPct: Math.max(1, toNum(set?.price_alert_threshold_pct, 5)),
        targetMarginPct: set?.target_margin_pct != null ? toNum(set.target_margin_pct) : null,
        preferences: prefsByBiz.get(bid) ?? defaultPrefs(uid, bid),
        ingredients: ings,
        products: prodsByBiz.get(bid) ?? [],
      });
    }
    return out;
  }
}
