import { resolve } from 'node:path';
import pg from 'pg';
import { buildApp } from './app.ts';
import { readConfig } from './config.ts';

const config = readConfig();
const pool = new pg.Pool({ connectionString: config.DATABASE_URL });
const app = await buildApp({
  pool,
  appOrigin: config.APP_ORIGIN,
  webRoot: config.WEB_ROOT && resolve(config.WEB_ROOT),
  logger: true,
  inviteCode: config.INVITE_CODE,
  trustedProxies: config.TRUST_PROXY,
});
// Without this, a dropped idle connection would stop the server.
pool.on('error', (error) =>
  app.log.error({ code: (error as { code?: string }).code }, 'database connection lost'),
);
app.addHook('onClose', () => pool.end());

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void app.close());
await app.listen({ port: config.PORT, host: config.HOST });
