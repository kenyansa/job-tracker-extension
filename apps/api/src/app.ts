import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import {
  ConnectRequest,
  Credentials,
  DeleteAccount,
  ForgotPassword,
  JobPatch,
  NewJob,
  Registration,
  ResetPassword,
} from '@job-tracker/contracts';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import * as accounts from './accounts.ts';
import { sameSecret } from './crypto.ts';
import { HttpError } from './errors.ts';
import * as jobs from './jobs.ts';
import type { SendMail } from './mail.ts';

type Options = {
  pool: Pool;
  /** The only site whose pages may change data through a session cookie. */
  appOrigin: string;
  webRoot?: string | undefined;
  logger?: boolean;
  /** Sign-in, sign-up and code attempts allowed per minute from one address. */
  attemptsPerMinute?: number;
  /** Needed to create an account. Without it, anyone can. */
  inviteCode?: string | undefined;
  /** Proxies to believe about a person's address, as IP ranges with commas between. */
  trustedProxies?: string | undefined;
  /** Needed for password resets. */
  sendMail?: SendMail | undefined;
};

const sessionCookie = 'session';
const IdParams = z.object({ id: z.uuid('This item no longer exists.') });

export async function buildApp({
  pool,
  appOrigin,
  webRoot,
  logger = false,
  attemptsPerMinute = 10,
  inviteCode,
  trustedProxies,
  sendMail,
}: Options) {
  // Fastify logs the method, path and status only: never bodies, cookies or tokens.
  const app = Fastify({ logger, bodyLimit: 64 * 1024, trustProxy: trustedProxies ?? false });
  const https = appOrigin.startsWith('https:');

  await app.register(helmet, {
    strictTransportSecurity: https,
    contentSecurityPolicy: { directives: { upgradeInsecureRequests: https ? [] : null } },
  });
  await app.register(cookie);
  await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof z.ZodError) {
      return reply.code(400).send({ message: error.issues[0]?.message ?? 'Check what you entered.' });
    }
    const {
      statusCode = 500,
      message,
      code,
      stack,
    } = error as Error & { statusCode?: number; code?: string };
    if (statusCode < 500 || error instanceof HttpError) return reply.code(statusCode).send({ message });
    // A database error can quote the row it failed on, so its details stay out of the log.
    app.log.error(
      { code, at: stack?.split('\n').filter((line) => line.startsWith('    at ')) },
      'request failed',
    );
    return reply.code(500).send({ message: 'Something went wrong. Try again.' });
  });

  // Other sites cannot act as a signed-in person. The extension has no cookie, so its routes skip this.
  app.addHook('onRequest', (request, _reply, done) => {
    const path = request.url;
    const changes = !['GET', 'HEAD', 'OPTIONS'].includes(request.method);
    if (changes && !path.startsWith('/api/ext/') && request.headers.origin !== appOrigin) {
      done(new HttpError(403, `Open the dashboard at ${appOrigin}.`));
    } else done();
  });
  app.addHook('onSend', async (request, reply) => {
    if (request.url.startsWith('/api/')) reply.header('cache-control', 'no-store');
  });

  const cookieOptions = { path: '/', httpOnly: true, sameSite: 'strict', secure: https } as const;
  const attempts = { config: { rateLimit: { max: attemptsPerMinute, timeWindow: '1 minute' } } };

  async function signIn(reply: FastifyReply, user: accounts.User) {
    const token = await accounts.startSession(pool, user.id);
    reply.setCookie(sessionCookie, token, { ...cookieOptions, maxAge: accounts.sessionSeconds });
    return { email: user.email };
  }
  async function signedIn(request: FastifyRequest) {
    const token = request.cookies[sessionCookie];
    const user = token && (await accounts.sessionUser(pool, token));
    if (!user) throw new HttpError(401, 'Sign in to continue.');
    return user;
  }
  async function sendResetLink(send: SendMail, email: string) {
    const token = await accounts.createReset(pool, email);
    if (!token) return;
    await send({
      to: email,
      subject: 'Reset your Job Tracker password',
      // Browsers do not send the part after #, so the token stays out of server logs.
      text: `Open this link to choose a new password. It works once and lasts an hour.

${appOrigin}/#reset=${token}

If you did not ask for this, ignore this email. Your password has not changed.`,
    });
  }
  const bearer = (request: FastifyRequest) => /^Bearer (\S+)$/.exec(request.headers.authorization ?? '')?.[1];
  async function connected(request: FastifyRequest) {
    const token = bearer(request);
    const user = token && (await accounts.connectionUser(pool, token));
    if (!user) throw new HttpError(401, 'This extension is no longer connected. Connect it again.');
    return user;
  }

  // Not limited: a host that is refused here would think the service is down and restart it.
  app.get('/api/health', { config: { rateLimit: false } }, async () => {
    await pool.query('SELECT 1');
    return { ok: true };
  });

  // Accounts
  app.get('/api/auth/register', () => ({ inviteRequired: inviteCode !== undefined }));
  app.post('/api/auth/register', attempts, async (request, reply) => {
    const { email, password, inviteCode: given } = Registration.parse(request.body);
    if (inviteCode !== undefined && !sameSecret(given, inviteCode)) {
      throw new HttpError(403, 'This invite code is not right. Check it with the person who invited you.');
    }
    return signIn(reply.code(201), await accounts.register(pool, email, password));
  });
  app.post('/api/auth/login', attempts, async (request, reply) => {
    const { email, password } = Credentials.parse(request.body);
    return signIn(reply, await accounts.checkPassword(pool, email, password));
  });
  app.post('/api/auth/logout', async (request, reply) => {
    const token = request.cookies[sessionCookie];
    if (token) await accounts.endSession(pool, token);
    return reply.clearCookie(sessionCookie, cookieOptions).code(204).send();
  });
  app.post('/api/auth/forgot', attempts, async (request, reply) => {
    const { email } = ForgotPassword.parse(request.body);
    if (!sendMail) {
      throw new HttpError(503, 'Password reset is not set up yet. Ask the person who runs Job Tracker.');
    }
    // Not awaited: a slower reply, or an error, would show that the email has an account.
    void sendResetLink(sendMail, email).catch((error: unknown) =>
      app.log.error({ reason: error instanceof Error ? error.message : 'unknown' }, 'reset email not sent'),
    );
    return reply.code(204).send();
  });
  app.post('/api/auth/reset', attempts, async (request, reply) => {
    const { token, password } = ResetPassword.parse(request.body);
    await accounts.resetPassword(pool, token, password);
    return reply.clearCookie(sessionCookie, cookieOptions).code(204).send();
  });
  app.get('/api/me', async (request) => ({ email: (await signedIn(request)).email }));
  app.delete('/api/me', attempts, async (request, reply) => {
    const user = await signedIn(request);
    await accounts.deleteAccount(pool, user.id, DeleteAccount.parse(request.body).password);
    return reply.clearCookie(sessionCookie, cookieOptions).code(204).send();
  });

  // Jobs, for the dashboard
  app.get('/api/jobs', async (request) => ({
    jobs: await jobs.listJobs(pool, (await signedIn(request)).id),
  }));
  app.post('/api/jobs', async (request, reply) => {
    const user = await signedIn(request);
    const result = await jobs.addJob(pool, user.id, NewJob.parse(request.body));
    return reply.code(result.created ? 201 : 200).send(result);
  });
  app.patch('/api/jobs/:id', async (request) => {
    const user = await signedIn(request);
    return jobs.changeJob(pool, user.id, IdParams.parse(request.params).id, JobPatch.parse(request.body));
  });
  app.delete('/api/jobs/:id', async (request, reply) => {
    const user = await signedIn(request);
    await jobs.deleteJob(pool, user.id, IdParams.parse(request.params).id);
    return reply.code(204).send();
  });

  // Connected extensions, for the dashboard
  app.post('/api/pairing-code', async (request, reply) =>
    reply.code(201).send(await accounts.createPairingCode(pool, (await signedIn(request)).id)),
  );
  app.get('/api/connections', async (request) => ({
    connections: await accounts.listConnections(pool, (await signedIn(request)).id),
  }));
  app.delete('/api/connections/:id', async (request, reply) => {
    const user = await signedIn(request);
    await accounts.removeConnection(pool, user.id, IdParams.parse(request.params).id);
    return reply.code(204).send();
  });

  // The extension. Its token can add jobs, and cannot read, change or delete them.
  app.post('/api/ext/connect', attempts, async (request) =>
    accounts.connectExtension(pool, ConnectRequest.parse(request.body).code),
  );
  app.get('/api/ext/me', async (request) => ({ email: (await connected(request)).email }));
  app.post('/api/ext/jobs', async (request, reply) => {
    const user = await connected(request);
    const { created } = await jobs.addJob(pool, user.id, NewJob.parse(request.body));
    return reply.code(created ? 201 : 200).send({ created });
  });
  app.delete('/api/ext/connection', async (request, reply) => {
    const token = bearer(request);
    if (token) await accounts.removeConnectionByToken(pool, token);
    return reply.code(204).send();
  });

  if (webRoot) await app.register(fastifyStatic, { root: webRoot });
  app.setNotFoundHandler((_request, reply) => reply.code(404).send({ message: 'Not found.' }));
  return app;
}
