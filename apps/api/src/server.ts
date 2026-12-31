import { resolve } from 'node:path';
import pg from 'pg';
import { buildApp } from './app.ts';
import { readConfig } from './config.ts';
import { gmail, printMail } from './mail.ts';

const config = readConfig();
const pool = new pg.Pool({ connectionString: config.DATABASE_URL });
// Without the Gmail script, a public server says that resets are not set up. A local one prints the email instead.
const sendMail =
  config.GMAIL_SCRIPT_URL && config.GMAIL_SCRIPT_SECRET
    ? gmail(config.GMAIL_SCRIPT_URL, config.GMAIL_SCRIPT_SECRET)
    : config.APP_ORIGIN.startsWith('https:')
      ? undefined
      : printMail;
const app = await buildApp({
  pool,
  appOrigin: config.APP_ORIGIN,
  webRoot: config.WEB_ROOT && resolve(config.WEB_ROOT),
  logger: true,
  inviteCode: config.INVITE_CODE,
  trustedProxies: config.TRUST_PROXY,
  sendMail,
});
// Without this, a dropped idle connection would stop the server.
pool.on('error', (error) =>
  app.log.error({ code: (error as { code?: string }).code }, 'database connection lost'),
);
app.addHook('onClose', () => pool.end());

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void app.close());
await app.listen({ port: config.PORT, host: config.HOST });
