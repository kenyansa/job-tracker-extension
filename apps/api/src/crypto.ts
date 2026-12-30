import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

// Cost settings from the OWASP password storage guide. They are saved with each hash so they can be raised later.
const cost = { N: 2 ** 16, r: 8, p: 2 };

function derive(password: string, salt: Buffer, { N, r, p }: typeof cost) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password.normalize('NFKC'), salt, 32, { N, r, p, maxmem: 256 * N * r }, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, cost);
  return [cost.N, cost.r, cost.p, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password: string, stored: string) {
  const [N, r, p, salt, key] = stored.split('$');
  if (!salt || !key) throw new Error('Unreadable password hash');
  const actual = await derive(password, Buffer.from(salt, 'base64'), {
    N: Number(N),
    r: Number(r),
    p: Number(p),
  });
  return timingSafeEqual(actual, Buffer.from(key, 'base64'));
}

export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token: string) => createHash('sha256').update(token).digest();
/** Compares two secrets without the time taken showing how much of a guess was right. */
export const sameSecret = (a: string, b: string) => timingSafeEqual(hashToken(a), hashToken(b));

// 32 characters, without I, L, O and U, which are easy to misread.
const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function newPairingCode() {
  const code = Array.from(randomBytes(8), (byte) => alphabet[byte & 31]).join('');
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}
export const hashPairingCode = (code: string) => hashToken(code.toUpperCase().replace(/[^0-9A-Z]/g, ''));
