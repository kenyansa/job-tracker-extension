import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { scratchDatabase } from '../scripts/scratch-database.ts';
import { buildApp } from './app.ts';
import { readConfig } from './config.ts';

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
