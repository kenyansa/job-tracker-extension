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
  /** For password reset emails: the address of the deployed scripts/gmail.gs, and the secret it checks. */
  GMAIL_SCRIPT_URL: z.url().startsWith('https://script.google.com/').optional(),
  GMAIL_SCRIPT_SECRET: z.string().trim().min(16).optional(),
});
// A public address must not accept sign-ups from everyone just because a setting was forgotten.
const Config = Settings.refine(
  ({ APP_ORIGIN, INVITE_CODE }) => INVITE_CODE !== undefined || !APP_ORIGIN.startsWith('https:'),
  { path: ['INVITE_CODE'] },
).refine(
  ({ GMAIL_SCRIPT_URL, GMAIL_SCRIPT_SECRET }) =>
    (GMAIL_SCRIPT_URL === undefined) === (GMAIL_SCRIPT_SECRET === undefined),
  {
    path: ['GMAIL_SCRIPT_URL and GMAIL_SCRIPT_SECRET, which go together'],
  },
);

export function readConfig(env: NodeJS.ProcessEnv = process.env) {
  // Render says what the public address is. A custom domain still needs APP_ORIGIN.
  const result = Config.safeParse({ ...env, APP_ORIGIN: env.APP_ORIGIN ?? env.RENDER_EXTERNAL_URL });
  if (result.success) return result.data;
  // Names only: a value printed here could be a password.
  const names = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))];
  throw new Error(`Missing or wrong settings: ${names.join(', ')}. Run npm run setup, or check .env.`);
}
