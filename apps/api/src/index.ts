import { createApp } from './app.js';
import { env } from './env.js';
import { migrate } from './db/migrate.js';
import { cleanupExpiredSessions } from './lib/session.js';
import { ensureStorage } from './lib/storage.js';
import { expireTryonJobs, processTryonQueue } from './tryon/queue.js';

ensureStorage();
migrate();

const app = createApp();
const server = app.listen(env.PORT, () => {
  console.log(`[api] Legacy Leather House API listening on http://127.0.0.1:${env.PORT}`);
  console.log(`[api] try-on provider: ${env.TRYON_PROVIDER}`);
});

const queueTimer = setInterval(() => {
  void processTryonQueue().catch((error) => console.error('[tryon] queue error', error));
}, 5000);
queueTimer.unref();

const expiryTimer = setInterval(() => {
  try {
    const expired = expireTryonJobs();
    if (expired > 0) console.log(`[tryon] expired ${expired} job(s) and deleted their images`);
    cleanupExpiredSessions();
  } catch (error) {
    console.error('[maintenance] error', error);
  }
}, 60_000);
expiryTimer.unref();

function shutdown(signal: string) {
  console.log(`[api] ${signal} received, closing server`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  console.error('[api] unhandled rejection:', reason);
});
process.on('uncaughtException', (error) => {
  console.error('[api] uncaught exception:', error);
  shutdown('uncaughtException');
});
