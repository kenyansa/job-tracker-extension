import type { Pool } from 'pg';
import {
  hashPairingCode,
  hashPassword,
  hashToken,
  newPairingCode,
  newToken,
  verifyPassword,
} from './crypto.ts';
import { HttpError } from './errors.ts';

export type User = { id: string; email: string };

export const sessionSeconds = 30 * 24 * 60 * 60;
const codeSeconds = 10 * 60;

// Checked when the email is unknown, so the reply takes as long as for a wrong password.
const decoy = hashPassword(newToken());

export async function register(pool: Pool, email: string, password: string): Promise<User> {
  const { rows } = await pool.query<User>(
    `INSERT INTO users (email, password_hash) VALUES ($1, $2)
     ON CONFLICT (email) DO NOTHING RETURNING id, email`,
    [email, await hashPassword(password)],
  );
  if (!rows[0]) throw new HttpError(409, 'This email already has an account. Sign in instead.');
  return rows[0];
}

export async function checkPassword(pool: Pool, email: string, password: string): Promise<User> {
  const { rows } = await pool.query<User & { password_hash: string }>(
    'SELECT id, email, password_hash FROM users WHERE email = $1',
    [email],
  );
  const matches = await verifyPassword(password, rows[0]?.password_hash ?? (await decoy));
  if (!rows[0] || !matches) throw new HttpError(401, 'Wrong email or password.');
  return { id: rows[0].id, email: rows[0].email };
}

/** Deletes the person and, through the database's cascades, everything saved for them. */
export async function deleteAccount(pool: Pool, userId: string, password: string) {
  const { rows } = await pool.query<{ password_hash: string }>(
    'SELECT password_hash FROM users WHERE id = $1',
    [userId],
  );
  if (!rows[0] || !(await verifyPassword(password, rows[0].password_hash))) {
    throw new HttpError(403, 'Wrong password.');
  }
  await pool.query('DELETE FROM users WHERE id = $1', [userId]);
}

export async function startSession(pool: Pool, userId: string) {
  const token = newToken();
  await pool.query('DELETE FROM sessions WHERE expires_at < now()');
  await pool.query(
    'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))',
    [hashToken(token), userId, sessionSeconds],
  );
  return token;
}

export async function sessionUser(pool: Pool, token: string): Promise<User | undefined> {
  const { rows } = await pool.query<User>(
    `SELECT users.id, users.email FROM sessions JOIN users ON users.id = sessions.user_id
     WHERE token_hash = $1 AND expires_at > now()`,
    [hashToken(token)],
  );
  return rows[0];
}

export async function endSession(pool: Pool, token: string) {
  await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
}

/** Makes a code to type into the extension. A new code replaces the last one. */
export async function createPairingCode(pool: Pool, userId: string) {
  const code = newPairingCode();
  const { rows } = await pool.query<{ expiresAt: Date }>(
    `INSERT INTO pairing_codes (code_hash, user_id, expires_at)
     VALUES ($1, $2, now() + make_interval(secs => $3))
     ON CONFLICT (user_id) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at
     RETURNING expires_at AS "expiresAt"`,
    [hashPairingCode(code), userId, codeSeconds],
  );
  return { code, expiresAt: rows[0]?.expiresAt };
}

/** Swaps a code for a token. The delete makes each code work once, even if two people try together. */
export async function connectExtension(pool: Pool, code: string) {
  const token = newToken();
  const { rows } = await pool.query<{ email: string }>(
    `WITH used AS (
       DELETE FROM pairing_codes WHERE code_hash = $1 AND expires_at > now() RETURNING user_id
     ), added AS (
       INSERT INTO connections (user_id, token_hash) SELECT user_id, $2 FROM used RETURNING user_id
     )
     SELECT email FROM users JOIN added ON added.user_id = users.id`,
    [hashPairingCode(code), hashToken(token)],
  );
  if (!rows[0])
    throw new HttpError(400, 'This code is wrong or has expired. Get a new one from the dashboard.');
  return { token, email: rows[0].email };
}

export async function connectionUser(pool: Pool, token: string): Promise<User | undefined> {
  const { rows } = await pool.query<User>(
    `UPDATE connections SET last_used_at = now() FROM users
     WHERE token_hash = $1 AND users.id = connections.user_id RETURNING users.id, users.email`,
    [hashToken(token)],
  );
  return rows[0];
}

export async function listConnections(pool: Pool, userId: string) {
  const { rows } = await pool.query<{ id: string; createdAt: Date; lastUsedAt: Date | null }>(
    `SELECT id, created_at AS "createdAt", last_used_at AS "lastUsedAt" FROM connections
     WHERE user_id = $1 ORDER BY created_at DESC`,
    [userId],
  );
  return rows;
}

export async function removeConnection(pool: Pool, userId: string, id: string) {
  await pool.query('DELETE FROM connections WHERE user_id = $1 AND id = $2', [userId, id]);
}

export async function removeConnectionByToken(pool: Pool, token: string) {
  await pool.query('DELETE FROM connections WHERE token_hash = $1', [hashToken(token)]);
}
