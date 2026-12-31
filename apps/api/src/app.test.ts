import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { scratchDatabase } from '../scripts/scratch-database.ts';
import { buildApp } from './app.ts';
import { readConfig } from './config.ts';
import type { Mail } from './mail.ts';

const origin = 'http://localhost:5173';
const password = 'made-up test password';
let database: Awaited<ReturnType<typeof scratchDatabase>>;
let app: Awaited<ReturnType<typeof buildApp>>;

beforeAll(async () => {
  database = await scratchDatabase('api');
  app = await buildApp({ pool: database.pool, appOrigin: origin, attemptsPerMinute: 1000 });
});
afterAll(async () => {
  await app.close();
  await database.drop();
});

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

/** Calls the API as a person using the dashboard. */
async function person(email: string) {
  const reply = await app.inject({
    method: 'POST',
    url: '/api/auth/register',
    headers: { origin },
    payload: { email, password },
  });
  expect(reply.statusCode).toBe(201);
  const session = reply.cookies[0]?.value ?? '';
  return (method: Method, url: string, payload?: object) =>
    app.inject({ method, url, headers: { origin }, cookies: { session }, ...(payload && { payload }) });
}
const withToken = (token: string, method: Method, url: string, payload?: object) =>
  app.inject({ method, url, headers: { authorization: `Bearer ${token}` }, ...(payload && { payload }) });

async function pair(call: Awaited<ReturnType<typeof person>>) {
  const { code } = (await call('POST', '/api/pairing-code')).json<{ code: string }>();
  const reply = await app.inject({ method: 'POST', url: '/api/ext/connect', payload: { code } });
  return { code, token: reply.json<{ token: string }>().token };
}

describe('accounts', () => {
  it('signs in with the right password only', async () => {
    await person('signin@example.com');
    const login = (attempt: string) =>
      app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { origin },
        payload: { email: 'SignIn@example.com', password: attempt },
      });
    expect((await login(password)).statusCode).toBe(200);
    expect((await login('not the password')).statusCode).toBe(401);
  });

  it('keeps the session cookie away from scripts and other sites', async () => {
    const reply = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      headers: { origin },
      payload: { email: 'cookie@example.com', password },
    });
    expect(reply.cookies[0]).toMatchObject({ httpOnly: true, sameSite: 'Strict' });
  });

  it('stops working after signing out', async () => {
    const call = await person('signout@example.com');
    expect((await call('POST', '/api/auth/logout')).statusCode).toBe(204);
    expect((await call('GET', '/api/jobs')).statusCode).toBe(401);
  });

  it('refuses changes that come from another site', async () => {
    for (const from of ['https://evil.example', undefined]) {
      const reply = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: from ? { origin: from } : {},
        payload: { email: 'signin@example.com', password },
      });
      expect(reply.statusCode).toBe(403);
    }
  });

  it('limits password guesses', async () => {
    const strict = await buildApp({ pool: database.pool, appOrigin: origin, attemptsPerMinute: 2 });
    const guess = () =>
      strict.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { origin },
        payload: { email: 'nobody@example.com', password },
      });
    expect((await guess()).statusCode).toBe(401);
    expect((await guess()).statusCode).toBe(401);
    expect((await guess()).statusCode).toBe(429);
    await strict.close();
  });

  it('counts guesses per person behind a proxy, and ignores faked addresses', async () => {
    const strict = await buildApp({
      pool: database.pool,
      appOrigin: origin,
      attemptsPerMinute: 1,
      trustedProxies: 'loopback',
    });
    // The proxy adds the real address last. Anything before it came from the person.
    const guess = (forwarded: string) =>
      strict.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { origin, 'x-forwarded-for': forwarded },
        payload: { email: 'nobody@example.com', password },
      });
    expect((await guess('203.0.113.1')).statusCode).toBe(401);
    expect((await guess('203.0.113.2')).statusCode).toBe(401);
    expect((await guess('198.51.100.9, 203.0.113.1')).statusCode).toBe(429);
    await strict.close();
  });

  it('asks for the invite code when there is one', async () => {
    const inviteCode = 'made-up-invite-code';
    const invited = await buildApp({
      pool: database.pool,
      appOrigin: origin,
      attemptsPerMinute: 1000,
      inviteCode,
    });
    const register = (extra: object) =>
      invited.inject({
        method: 'POST',
        url: '/api/auth/register',
        headers: { origin },
        payload: { email: 'invited@example.com', password, ...extra },
      });
    const rules = await invited.inject({ method: 'GET', url: '/api/auth/register' });
    expect(rules.json()).toEqual({ inviteRequired: true });
    expect((await register({})).statusCode).toBe(403);
    expect((await register({ inviteCode: 'wrong' })).statusCode).toBe(403);
    expect((await register({ inviteCode })).statusCode).toBe(201);
    await invited.close();
  });

  it('deletes an account and everything in it, with the right password only', async () => {
    const call = await person('delete@example.com');
    const other = await person('keep@example.com');
    await other('POST', '/api/jobs', { title: 'Kept' });
    await call('POST', '/api/jobs', { title: 'Engineer' });
    const { token } = await pair(call);
    await call('POST', '/api/pairing-code');
    const count = async () => {
      const { rows } = await database.pool.query<{ total: number }>(
        `SELECT ((SELECT count(*) FROM users) + (SELECT count(*) FROM jobs) + (SELECT count(*) FROM sessions)
           + (SELECT count(*) FROM connections) + (SELECT count(*) FROM pairing_codes))::int AS total`,
      );
      return rows[0]?.total ?? 0;
    };
    const before = await count();

    expect((await call('DELETE', '/api/me', { password: 'not the password' })).statusCode).toBe(403);
    expect(await count()).toBe(before);
    expect((await call('DELETE', '/api/me', { password })).statusCode).toBe(204);

    // One each of: person, job, session, connection and code.
    expect(await count()).toBe(before - 5);
    expect((await call('GET', '/api/me')).statusCode).toBe(401);
    expect((await withToken(token, 'GET', '/api/ext/me')).statusCode).toBe(401);
    expect((await other('GET', '/api/jobs')).json()).toMatchObject({ jobs: [{ title: 'Kept' }] });
  });
});

describe('jobs', () => {
  it('adds, changes, lists and deletes', async () => {
    const call = await person('jobs@example.com');
    const added = await call('POST', '/api/jobs', { title: ' Engineer ', company: 'Acme' });
    expect(added.statusCode).toBe(201);
    const { job } = added.json<{ job: { id: string } }>();
    expect(job).toMatchObject({ title: 'Engineer', status: 'saved', url: null });

    // A change to one field must leave the others as they are.
    const changed = await call('PATCH', `/api/jobs/${job.id}`, { status: 'applied' });
    expect(changed.json()).toMatchObject({ title: 'Engineer', company: 'Acme', status: 'applied' });

    expect((await call('DELETE', `/api/jobs/${job.id}`)).statusCode).toBe(204);
    expect((await call('GET', '/api/jobs')).json()).toEqual({ jobs: [] });
  });

  it('saves the same link once', async () => {
    const call = await person('twice@example.com');
    const job = { title: 'Engineer', url: 'https://jobs.example.com/1' };
    expect((await call('POST', '/api/jobs', job)).statusCode).toBe(201);
    const again = await call('POST', '/api/jobs', { ...job, title: 'Other' });
    expect(again.statusCode).toBe(200);
    expect(again.json()).toMatchObject({ created: false, job: { title: 'Engineer' } });
  });

  it('refuses links that could run code', async () => {
    const call = await person('links@example.com');
    const reply = await call('POST', '/api/jobs', { title: 'Engineer', url: 'javascript:alert(1)' });
    expect(reply.statusCode).toBe(400);
  });

  it("hides one person's jobs from another", async () => {
    const owner = await person('owner@example.com');
    const other = await person('other@example.com');
    const { job } = (await owner('POST', '/api/jobs', { title: 'Private' })).json<{ job: { id: string } }>();
    expect((await other('GET', '/api/jobs')).json()).toEqual({ jobs: [] });
    expect((await other('PATCH', `/api/jobs/${job.id}`, { title: 'Taken' })).statusCode).toBe(404);
    expect((await other('DELETE', `/api/jobs/${job.id}`)).statusCode).toBe(404);
    expect((await owner('GET', '/api/jobs')).json()).toMatchObject({ jobs: [{ title: 'Private' }] });
  });
});

describe('extension', () => {
  it('connects with a code that works once', async () => {
    const call = await person('pair@example.com');
    const { code, token } = await pair(call);
    expect((await withToken(token, 'GET', '/api/ext/me')).json()).toEqual({ email: 'pair@example.com' });
    const again = await app.inject({ method: 'POST', url: '/api/ext/connect', payload: { code } });
    expect(again.statusCode).toBe(400);
  });

  it('refuses an expired code', async () => {
    const call = await person('late@example.com');
    const { code } = (await call('POST', '/api/pairing-code')).json<{ code: string }>();
    await database.pool.query(
      `UPDATE pairing_codes SET expires_at = now() - interval '1 second'
       WHERE user_id = (SELECT id FROM users WHERE email = 'late@example.com')`,
    );
    const reply = await app.inject({ method: 'POST', url: '/api/ext/connect', payload: { code } });
    expect(reply.statusCode).toBe(400);
  });

  it('can add jobs but not read them', async () => {
    const call = await person('scope@example.com');
    const { token } = await pair(call);
    expect((await withToken(token, 'POST', '/api/ext/jobs', { title: 'Engineer' })).json()).toEqual({
      created: true,
    });
    expect((await withToken(token, 'GET', '/api/jobs')).statusCode).toBe(401);
    expect((await call('GET', '/api/jobs')).json()).toMatchObject({ jobs: [{ title: 'Engineer' }] });
  });

  it('stops working when removed from the dashboard', async () => {
    const call = await person('revoke@example.com');
    const { token } = await pair(call);
    const { connections } = (await call('GET', '/api/connections')).json<{ connections: { id: string }[] }>();
    await call('DELETE', `/api/connections/${connections[0]?.id}`);
    expect((await withToken(token, 'POST', '/api/ext/jobs', { title: 'Late' })).statusCode).toBe(401);
  });
});

describe('password reset', () => {
  const mails: Mail[] = [];
  let mailing: typeof app;
  beforeAll(async () => {
    mailing = await buildApp({
      pool: database.pool,
      appOrigin: origin,
      attemptsPerMinute: 1000,
      sendMail: (mail) => {
        mails.push(mail);
        return Promise.resolve();
      },
    });
  });
  afterAll(() => mailing.close());

  const post = (url: string, payload: object, to = mailing) =>
    to.inject({ method: 'POST', url, headers: { origin }, payload });
  const mailsTo = (email: string) => mails.filter((mail) => mail.to === email);
  async function askForLink(email: string) {
    const before = mailsTo(email).length;
    expect((await post('/api/auth/forgot', { email })).statusCode).toBe(204);
    await vi.waitFor(() => expect(mailsTo(email)).toHaveLength(before + 1), 10_000);
    const token = /#reset=([\w-]+)$/m.exec(mailsTo(email).at(-1)?.text ?? '')?.[1];
    expect(token).toBeDefined();
    return token ?? '';
  }
  const age = (email: string, column: 'created_at' | 'expires_at') =>
    database.pool.query(
      `UPDATE password_resets SET ${column} = now() - interval '2 minutes'
       WHERE user_id = (SELECT id FROM users WHERE email = $1)`,
      [email],
    );

  it('changes the password once and signs out everywhere', async () => {
    const email = 'forgot@example.com';
    const call = await person(email);
    const other = await person('bystander@example.com');
    const token = await askForLink(email);
    const next = 'a new made-up password';

    expect((await post('/api/auth/reset', { token, password: 'too short' })).statusCode).toBe(400);
    expect((await post('/api/auth/reset', { token, password: next })).statusCode).toBe(204);
    expect((await call('GET', '/api/me')).statusCode).toBe(401);
    expect((await other('GET', '/api/me')).statusCode).toBe(200);
    expect((await post('/api/auth/login', { email, password })).statusCode).toBe(401);
    expect((await post('/api/auth/login', { email, password: next })).statusCode).toBe(200);
    expect((await post('/api/auth/reset', { token, password })).statusCode).toBe(400);
  });

  it('refuses an expired link and one that was replaced', async () => {
    const email = 'slow@example.com';
    await person(email);
    const first = await askForLink(email);
    await age(email, 'created_at');
    const second = await askForLink(email);
    expect((await post('/api/auth/reset', { token: first, password })).statusCode).toBe(400);
    await age(email, 'expires_at');
    expect((await post('/api/auth/reset', { token: second, password })).statusCode).toBe(400);
  });

  it('gives the same answer for an unknown email, and sends one email a minute', async () => {
    const email = 'often@example.com';
    await person(email);
    await askForLink(email);
    expect((await post('/api/auth/forgot', { email })).statusCode).toBe(204);
    expect((await post('/api/auth/forgot', { email: 'nobody@example.com' })).statusCode).toBe(204);
    // A later email shows that the two before it had their chance.
    await person('after@example.com');
    await askForLink('after@example.com');
    expect(mailsTo(email)).toHaveLength(1);
    expect(mailsTo('nobody@example.com')).toHaveLength(0);
  });

  it('stores only a hash of the link', async () => {
    await person('hashed@example.com');
    const token = await askForLink('hashed@example.com');
    const { rows } = await database.pool.query<{ content: string }>(
      `SELECT row_to_json(password_resets)::text || encode(token_hash, 'escape') AS content FROM password_resets`,
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.some((row) => row.content.includes(token))).toBe(false);
  });

  it('says so when email is not set up', async () => {
    const reply = await post('/api/auth/forgot', { email: 'forgot@example.com' }, app);
    expect(reply.statusCode).toBe(503);
    expect(reply.json<{ message: string }>().message).toMatch(/not set up/);
  });
});

it('answers health checks however many there are', async () => {
  const replies = await Promise.all(
    Array.from({ length: 310 }, () => app.inject({ method: 'GET', url: '/api/health' })),
  );
  expect(replies.every((reply) => reply.statusCode === 200)).toBe(true);
});

describe('settings', () => {
  it("uses Render's public address unless another is set", () => {
    const settings = {
      DATABASE_URL: 'postgresql://localhost/test',
      INVITE_CODE: 'made-up-invite-code',
      RENDER_EXTERNAL_URL: 'https://job-tracker.onrender.com',
    };
    expect(readConfig(settings).APP_ORIGIN).toBe('https://job-tracker.onrender.com');
    expect(readConfig({ ...settings, APP_ORIGIN: 'https://jobs.example.com' }).APP_ORIGIN).toBe(
      'https://jobs.example.com',
    );
  });

  it('needs the email address and secret together', () => {
    const settings = {
      DATABASE_URL: 'postgres://localhost/test',
      APP_ORIGIN: origin,
      GMAIL_SCRIPT_URL: 'https://script.google.com/macros/s/made-up/exec',
    };
    expect(() => readConfig(settings)).toThrow(/GMAIL_SCRIPT_SECRET/);
    const secret = 'made-up-mail-secret';
    expect(readConfig({ ...settings, GMAIL_SCRIPT_SECRET: secret }).GMAIL_SCRIPT_SECRET).toBe(secret);
  });

  it('refuses a public address without an invite code', () => {
    const settings = { DATABASE_URL: 'postgres://localhost/test', APP_ORIGIN: 'https://jobs.example.com' };
    expect(() => readConfig(settings)).toThrow(/INVITE_CODE/);
    expect(readConfig({ ...settings, INVITE_CODE: 'made-up-invite-code' }).APP_ORIGIN).toBe(
      settings.APP_ORIGIN,
    );
  });
});

describe('secrets', () => {
  it('stores no usable password, session, token or code', async () => {
    const reply = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      headers: { origin },
      payload: { email: 'stored@example.com', password },
    });
    const session = reply.cookies[0]?.value ?? '';
    const call = (method: Method, url: string) =>
      app.inject({ method, url, headers: { origin }, cookies: { session } });
    const { token } = await pair(call);
    const { code } = (await call('POST', '/api/pairing-code')).json<{ code: string }>();

    const { rows } = await database.pool.query<{ content: string }>(`
      SELECT row_to_json(users)::text AS content FROM users
      UNION ALL SELECT row_to_json(sessions)::text || encode(token_hash, 'escape') FROM sessions
      UNION ALL SELECT row_to_json(connections)::text || encode(token_hash, 'escape') FROM connections
      UNION ALL SELECT row_to_json(pairing_codes)::text || encode(code_hash, 'escape') FROM pairing_codes`);
    const stored = rows.map((row) => row.content).join('\n');
    for (const secret of [password, session, token, code, code.replace('-', '')]) {
      expect(secret).not.toBe('');
      expect(stored.includes(secret)).toBe(false);
    }
  });

  it('names a wrong setting without printing its value', () => {
    const read = () => readConfig({ DATABASE_URL: 'hunter2', APP_ORIGIN: origin });
    expect(read).toThrow(/DATABASE_URL/);
    expect(read).not.toThrow(/hunter2/);
  });
});
