import { z } from 'zod';

const Settings = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  APP_ORIGIN: z.url({ protocol: /^https?$/ }).transform((url) => new URL(url).origin),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().default('127.0.0.1'),
  /** Folder of the built dashboard. Leave unset in development, where Vite serves it. */
  WEB_ROOT: z.string().optional(),
  /** Needed to create an account. Leave unset to let anyone who can open the dashboard sign up. */
  INVITE_CODE: z.string().trim().min(16).max(200).optional(),
  /** Address ranges of the proxies in front of the API, with commas between. Only these may say who a request is from. */
  TRUST_PROXY: z.string().trim().min(1).optional(),
});
// A public address must not accept sign-ups from everyone just because a setting was forgotten.
const Config = Settings.refine(
  ({ APP_ORIGIN, INVITE_CODE }) => INVITE_CODE !== undefined || !APP_ORIGIN.startsWith('https:'),
  { path: ['INVITE_CODE'] },
);

export function readConfig(env: NodeJS.ProcessEnv = process.env) {
  const result = Config.safeParse(env);
  if (result.success) return result.data;
  // Names only: a value printed here could be a password.
  const names = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))];
  throw new Error(`Missing or wrong settings: ${names.join(', ')}. Run npm run setup, or check .env.`);
}
