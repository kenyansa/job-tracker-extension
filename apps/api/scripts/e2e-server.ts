// The real API and built dashboard on an empty database, for the browser tests.
import { fileURLToPath } from 'node:url';
import { buildApp } from '../src/app.ts';
import { scratchDatabase } from './scratch-database.ts';

const database = await scratchDatabase('e2e');
const app = await buildApp({
  pool: database.pool,
  appOrigin: 'http://localhost:4100',
  inviteCode: 'made-up-invite-code',
  webRoot: fileURLToPath(new URL('../../web/dist', import.meta.url)),
});
await app.listen({ port: 4100, host: '127.0.0.1' });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void app
      .close()
      .then(() => database.drop())
      .then(() => process.exit(0));
  });
}
