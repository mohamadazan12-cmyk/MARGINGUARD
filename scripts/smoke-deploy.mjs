/**
 * MarginGuard Post-Deployment Smoke Test
 * Usage:
 *   FRONTEND_URL=https://your-app.vercel.app BACKEND_URL=https://your-api.onrender.com node scripts/smoke-deploy.mjs
 */

const FRONTEND_URL = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
const BACKEND_URL = (process.env.BACKEND_URL || 'http://localhost:3001').replace(/\/+$/, '');

async function check(name, fn) {
  try {
    const detail = await fn();
    console.log(`PASS: ${name}${detail ? ` (${detail})` : ''}`);
    return true;
  } catch (err) {
    console.error(`FAIL: ${name} — ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}

async function main() {
  const results = [];

  results.push(
    await check('BACKEND_HEALTH', async () => {
      const r = await fetch(`${BACKEND_URL}/api/health`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const json = await r.json();
      if (json.status !== 'ok' || !json.ready) throw new Error('status not ok');
      return `v${json.appVersion}, supabase=${json.supabase?.configured}, push=${json.notifications?.pushConfigured}`;
    })
  );

  results.push(
    await check('MARKET_PROVINCES', async () => {
      const r = await fetch(`${BACKEND_URL}/api/market/regions?level=province`);
      const json = await r.json();
      if (!Array.isArray(json.data) || json.data.length < 30) {
        throw new Error(`expected >=30 provinces, got ${json.data?.length ?? 0}`);
      }
      return `provinces=${json.data.length}`;
    })
  );

  results.push(
    await check('NOTIFICATIONS_CONFIG_PUBLIC_ONLY', async () => {
      const r = await fetch(`${BACKEND_URL}/api/notifications/config`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const json = await r.json();
      if ('vapidPrivateKey' in json || 'privateKey' in json) {
        throw new Error('SECURITY: private key leaked!');
      }
      return `pushConfigured=${Boolean(json.pushConfigured)}`;
    })
  );

  results.push(
    await check('CRON_REJECTS_UNAUTHENTICATED', async () => {
      const r = await fetch(`${BACKEND_URL}/api/cron/price-alerts`, { method: 'POST' });
      if (r.status !== 401 && r.status !== 503) {
        throw new Error(`expected 401 or 503, got HTTP ${r.status}`);
      }
      return `HTTP ${r.status}`;
    })
  );

  results.push(
    await check('PWA_MANIFEST_AND_SW', async () => {
      const [mRes, swRes, offRes] = await Promise.all([
        fetch(`${FRONTEND_URL}/manifest.webmanifest`),
        fetch(`${FRONTEND_URL}/sw.js`),
        fetch(`${FRONTEND_URL}/offline.html`),
      ]);
      if (!mRes.ok || !swRes.ok || !offRes.ok) {
        throw new Error(`manifest=${mRes.status}, sw=${swRes.status}, offline=${offRes.status}`);
      }
      const manifest = await mRes.json();
      if (manifest.name !== 'MarginGuard' || manifest.display !== 'standalone') {
        throw new Error('invalid manifest fields');
      }
      return `icons=${manifest.icons?.length ?? 0}`;
    })
  );

  const passed = results.filter(Boolean).length;
  console.log(`\nSMOKE SUMMARY: ${passed}/${results.length} PASSED`);
  if (passed !== results.length) process.exit(1);
}

main();
