import { createApp } from '../backend/dist/app.js';

// Single-origin Vercel Serverless Function hosting the full MarginGuard Express API (/api/*).
// Built by `npm run build` prior to Vercel function packaging.
const { app } = createApp();

export const config = {
  maxDuration: 60,
};

export default app;
