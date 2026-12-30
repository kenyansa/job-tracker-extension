import { z } from 'zod';

const Config = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  APP_ORIGIN: z.url({ protocol: /^https?$/ }).transform((url) => new URL(url).origin),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().default('127.0.0.1'),
  /** Folder of the built dashboard. Leave unset in development, where Vite serves it. */
  WEB_ROOT: z.string().optional(),
});

export function readConfig(env: NodeJS.ProcessEnv = process.env) {
  const result = Config.safeParse(env);
  if (result.success) return result.data;
  // Names only: a value printed here could be a password.
  const names = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))];
  throw new Error(`Missing or wrong settings: ${names.join(', ')}. Run npm run setup, or check .env.`);
}
