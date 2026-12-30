// The real API and built dashboard on an empty database, for the browser tests.
import { fileURLToPath } from 'node:url';
import { buildApp } from '../src/app.ts';
import type { Mail } from '../src/mail.ts';
import { scratchDatabase } from './scratch-database.ts';

const database = await scratchDatabase('e2e');
const mails: Mail[] = [];
const app = await buildApp({
  pool: database.pool,
  appOrigin: 'http://localhost:4100',
  inviteCode: 'made-up-invite-code',
  sendMail: (mail) => {
    mails.push(mail);
    return Promise.resolve();
  },
  webRoot: fileURLToPath(new URL('../../web/dist', import.meta.url)),
});
// Lets a test read the emails that would have been sent.
app.get('/test/mails', () => mails);
await app.listen({ port: 4100, host: '127.0.0.1' });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void app
      .close()
      .then(() => database.drop())
      .then(() => process.exit(0));
  });
}
