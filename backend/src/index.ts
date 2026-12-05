import { loadEnv } from './config/env.js';
import { createApp } from './app.js';

const env = loadEnv();
const { app, aiAdapter } = createApp({ env });
const aiHealth = aiAdapter.getHealthStatus();

app.listen(env.PORT, () => {
  // Never log secrets or API keys
  console.info(
    `[marginguard-backend] Listening on http://localhost:${env.PORT} (AI mode=${aiHealth.providerMode}, configured=${aiHealth.configured}, status=${aiHealth.status})`
  );
});
