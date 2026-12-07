-- ============================================================================
-- MarginGuard — Phase 3.1 Migration 0005:
-- Smart Push Notifications, Delivery Audit, Atomic Demo AI Quota & Cron Indexes
-- ============================================================================
-- Non-destructive additive migration compatible with 0001–0004.
-- Security Principles:
-- - Strict ownership binding to auth.users(id) + composite FK to businesses.
-- - FORCE ROW LEVEL SECURITY on EVERY new table.
-- - `anon` has ZERO privileges on all private/internal tables.
-- - Push delivery logs & Demo quota tables deny direct client mutations.
-- - DB-enforced dedup on (business_id, dedup_key) and (notification_id, subscription_id).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. notification_preferences (per-business notification toggles & cooldown)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notification_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  business_id UUID NOT NULL,
  push_enabled BOOLEAN NOT NULL DEFAULT false,
  price_alert_enabled BOOLEAN NOT NULL DEFAULT true,
  hpp_risk_enabled BOOLEAN NOT NULL DEFAULT true,
  margin_risk_enabled BOOLEAN NOT NULL DEFAULT true,
  cooldown_hours INTEGER NOT NULL DEFAULT 12 CHECK (cooldown_hours BETWEEN 1 AND 168),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_notification_preferences_user_business UNIQUE (user_id, business_id),
  CONSTRAINT fk_notification_preferences_business
    FOREIGN KEY (user_id, business_id)
    REFERENCES public.businesses(owner_user_id, id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_notification_preferences_push_enabled
  ON public.notification_preferences(business_id)
  WHERE push_enabled = true;

DROP TRIGGER IF EXISTS trg_notification_preferences_updated_at ON public.notification_preferences;
CREATE TRIGGER trg_notification_preferences_updated_at
  BEFORE UPDATE ON public.notification_preferences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. push_subscriptions (multi-device Web Push endpoints per authenticated user)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  business_id UUID NOT NULL,
  endpoint TEXT NOT NULL CHECK (length(endpoint) BETWEEN 20 AND 2048),
  endpoint_hash CHAR(64) NOT NULL,
  p256dh TEXT NOT NULL CHECK (length(p256dh) BETWEEN 20 AND 256),
  auth_secret TEXT NOT NULL CHECK (length(auth_secret) BETWEEN 12 AND 128),
  user_agent VARCHAR(200),
  platform VARCHAR(40) NOT NULL DEFAULT 'unknown' CHECK (
    platform IN ('android', 'ios', 'desktop', 'unknown')
  ),
  is_active BOOLEAN NOT NULL DEFAULT true,
  failure_count INTEGER NOT NULL DEFAULT 0 CHECK (failure_count >= 0),
  last_delivered_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_push_subscriptions_user_endpoint UNIQUE (user_id, endpoint_hash),
  CONSTRAINT fk_push_subscriptions_business
    FOREIGN KEY (user_id, business_id)
    REFERENCES public.businesses(owner_user_id, id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_active
  ON public.push_subscriptions(user_id, is_active);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_business_active
  ON public.push_subscriptions(business_id)
  WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_endpoint_hash
  ON public.push_subscriptions(endpoint_hash);

DROP TRIGGER IF EXISTS trg_push_subscriptions_updated_at ON public.push_subscriptions;
CREATE TRIGGER trg_push_subscriptions_updated_at
  BEFORE UPDATE ON public.push_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. notifications (privacy-safe in-app & push notification center records)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  business_id UUID NOT NULL,
  category TEXT NOT NULL CHECK (
    category IN ('ingredient_price', 'hpp_risk', 'margin_risk', 'test', 'system')
  ),
  severity TEXT NOT NULL DEFAULT 'warning' CHECK (
    severity IN ('critical', 'warning', 'info')
  ),
  title VARCHAR(120) NOT NULL,
  body VARCHAR(280) NOT NULL,
  target_url VARCHAR(160) NOT NULL DEFAULT '/app/risiko',
  dedup_key VARCHAR(180) NOT NULL,
  cooldown_until TIMESTAMPTZ,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_read BOOLEAN NOT NULL DEFAULT false,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_notifications_business_dedup UNIQUE (business_id, dedup_key),
  CONSTRAINT fk_notifications_business
    FOREIGN KEY (user_id, business_id)
    REFERENCES public.businesses(owner_user_id, id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread_created
  ON public.notifications(user_id, is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_business_created
  ON public.notifications(business_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_business_cooldown
  ON public.notifications(business_id, category, cooldown_until DESC);

DROP TRIGGER IF EXISTS trg_notifications_updated_at ON public.notifications;
CREATE TRIGGER trg_notifications_updated_at
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. notification_delivery_logs (per-device push delivery audit & dedup)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notification_delivery_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id UUID NOT NULL REFERENCES public.notifications(id) ON DELETE CASCADE,
  subscription_id UUID NOT NULL REFERENCES public.push_subscriptions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('queued', 'sent', 'failed', 'expired', 'skipped')),
  http_status INTEGER,
  error_code VARCHAR(80),
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_delivery_notification_subscription UNIQUE (notification_id, subscription_id)
);

CREATE INDEX IF NOT EXISTS idx_notification_delivery_user_time
  ON public.notification_delivery_logs(user_id, attempted_at DESC);

CREATE INDEX IF NOT EXISTS idx_notification_delivery_sub_status
  ON public.notification_delivery_logs(subscription_id, status);

-- ----------------------------------------------------------------------------
-- 5. ai_demo_session_usage (persistent atomic Mode Demo quota — SERVICE ROLE ONLY)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_demo_session_usage (
  session_hash CHAR(64) NOT NULL,
  day_key DATE NOT NULL,
  used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  pending_count INTEGER NOT NULL DEFAULT 0 CHECK (pending_count >= 0),
  daily_limit INTEGER NOT NULL DEFAULT 5 CHECK (daily_limit >= 1),
  ip_hash CHAR(64),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (session_hash, day_key)
);

CREATE INDEX IF NOT EXISTS idx_ai_demo_session_usage_day
  ON public.ai_demo_session_usage(day_key);

-- Extend ai_global_usage allowed bucket_scope values non-destructively for Demo RPM & Global RPD
ALTER TABLE public.ai_global_usage
  DROP CONSTRAINT IF EXISTS ai_global_usage_bucket_scope_check;

ALTER TABLE public.ai_global_usage
  ADD CONSTRAINT ai_global_usage_bucket_scope_check CHECK (
    bucket_scope IN (
      'global_rpm',
      'global_rpd',
      'demo_ip_day',
      'demo_ip_rpm',
      'demo_session_rpm',
      'demo_global_rpd'
    )
  );

-- ----------------------------------------------------------------------------
-- 6. Performance Indexes for Scheduled Price Monitoring Cron (Section 11)
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_businesses_reference_region_active
  ON public.businesses(reference_region_key)
  WHERE reference_region_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ingredients_monitored_commodity
  ON public.ingredients(business_id, commodity_id)
  WHERE archived_at IS NULL AND confirmed_at IS NOT NULL AND commodity_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 7. Strict RLS & Least-Privilege Grants
-- ----------------------------------------------------------------------------
REVOKE ALL ON TABLE
  public.notification_preferences,
  public.push_subscriptions,
  public.notifications,
  public.notification_delivery_logs,
  public.ai_demo_session_usage
FROM anon;

REVOKE ALL ON TABLE
  public.notification_delivery_logs,
  public.ai_demo_session_usage
FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.notification_preferences,
  public.push_subscriptions
TO authenticated;

-- Authenticated users can read, mark-read, and delete their own notifications;
-- creating notifications is strictly server-side (cron / verified test endpoint).
REVOKE ALL ON TABLE public.notifications FROM authenticated;
GRANT SELECT, UPDATE, DELETE ON TABLE public.notifications TO authenticated;
GRANT SELECT ON TABLE public.notification_delivery_logs TO authenticated;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.notification_preferences,
  public.push_subscriptions,
  public.notifications,
  public.notification_delivery_logs,
  public.ai_demo_session_usage
TO service_role;

ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences FORCE ROW LEVEL SECURITY;

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications FORCE ROW LEVEL SECURITY;

ALTER TABLE public.notification_delivery_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_delivery_logs FORCE ROW LEVEL SECURITY;

ALTER TABLE public.ai_demo_session_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_demo_session_usage FORCE ROW LEVEL SECURITY;

-- Policies: notification_preferences
DROP POLICY IF EXISTS notif_prefs_select_own ON public.notification_preferences;
CREATE POLICY notif_prefs_select_own ON public.notification_preferences
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS notif_prefs_insert_own ON public.notification_preferences;
CREATE POLICY notif_prefs_insert_own ON public.notification_preferences
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS notif_prefs_update_own ON public.notification_preferences;
CREATE POLICY notif_prefs_update_own ON public.notification_preferences
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS notif_prefs_delete_own ON public.notification_preferences;
CREATE POLICY notif_prefs_delete_own ON public.notification_preferences
  FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Policies: push_subscriptions
DROP POLICY IF EXISTS push_subs_select_own ON public.push_subscriptions;
CREATE POLICY push_subs_select_own ON public.push_subscriptions
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS push_subs_insert_own ON public.push_subscriptions;
CREATE POLICY push_subs_insert_own ON public.push_subscriptions
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS push_subs_update_own ON public.push_subscriptions;
CREATE POLICY push_subs_update_own ON public.push_subscriptions
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS push_subs_delete_own ON public.push_subscriptions;
CREATE POLICY push_subs_delete_own ON public.push_subscriptions
  FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Policies: notifications
DROP POLICY IF EXISTS notifications_select_own ON public.notifications;
CREATE POLICY notifications_select_own ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS notifications_update_own ON public.notifications;
CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS notifications_delete_own ON public.notifications;
CREATE POLICY notifications_delete_own ON public.notifications
  FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Policies: notification_delivery_logs (read-only for own user)
DROP POLICY IF EXISTS delivery_logs_select_own ON public.notification_delivery_logs;
CREATE POLICY delivery_logs_select_own ON public.notification_delivery_logs
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- ----------------------------------------------------------------------------
-- 8. Atomic Demo AI Quota Reservation RPCs (SERVICE ROLE ONLY)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reserve_ai_demo_quota(
  p_session_hash CHAR(64),
  p_day_key DATE,
  p_daily_limit INTEGER DEFAULT 5,
  p_ip_hash CHAR(64) DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row RECORD;
BEGIN
  INSERT INTO public.ai_demo_session_usage (
    session_hash, day_key, used_count, pending_count, daily_limit, ip_hash
  )
  VALUES (
    p_session_hash, p_day_key, 0, 0, p_daily_limit, p_ip_hash
  )
  ON CONFLICT (session_hash, day_key) DO UPDATE
    SET daily_limit = EXCLUDED.daily_limit,
        ip_hash = COALESCE(EXCLUDED.ip_hash, public.ai_demo_session_usage.ip_hash);

  SELECT * INTO v_row
  FROM public.ai_demo_session_usage
  WHERE session_hash = p_session_hash AND day_key = p_day_key
  FOR UPDATE;

  IF (v_row.used_count + v_row.pending_count) >= p_daily_limit THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'used', v_row.used_count,
      'limit', p_daily_limit,
      'remaining', GREATEST(0, p_daily_limit - v_row.used_count)
    );
  END IF;

  UPDATE public.ai_demo_session_usage
  SET pending_count = pending_count + 1,
      updated_at = timezone('utc', now())
  WHERE session_hash = p_session_hash AND day_key = p_day_key;

  RETURN jsonb_build_object(
    'allowed', true,
    'used', v_row.used_count,
    'limit', p_daily_limit,
    'remaining', GREATEST(0, p_daily_limit - v_row.used_count)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_ai_demo_quota(
  p_session_hash CHAR(64),
  p_day_key DATE,
  p_commit BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row RECORD;
BEGIN
  SELECT * INTO v_row
  FROM public.ai_demo_session_usage
  WHERE session_hash = p_session_hash AND day_key = p_day_key
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('used', 0, 'limit', 5, 'remaining', 5);
  END IF;

  UPDATE public.ai_demo_session_usage
  SET pending_count = GREATEST(0, pending_count - 1),
      used_count = CASE
        WHEN p_commit THEN LEAST(daily_limit, used_count + 1)
        ELSE used_count
      END,
      updated_at = timezone('utc', now())
  WHERE session_hash = p_session_hash AND day_key = p_day_key
  RETURNING used_count, daily_limit INTO v_row;

  RETURN jsonb_build_object(
    'used', v_row.used_count,
    'limit', v_row.daily_limit,
    'remaining', GREATEST(0, v_row.daily_limit - v_row.used_count)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_ai_demo_quota(CHAR(64), DATE, INTEGER, CHAR(64)) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_ai_demo_quota(CHAR(64), DATE, INTEGER, CHAR(64)) TO service_role;

REVOKE ALL ON FUNCTION public.finalize_ai_demo_quota(CHAR(64), DATE, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_ai_demo_quota(CHAR(64), DATE, BOOLEAN) TO service_role;
