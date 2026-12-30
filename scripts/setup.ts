// Makes a private .env with a random password, and turns on the hook that blocks secrets in commits.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';

if (existsSync('.env')) {
  console.log('.env already exists, so it was left as it is.');
} else {
  const password = randomBytes(24).toString('hex');
  const lines = [
    `POSTGRES_PASSWORD=${password}`,
    `DATABASE_URL=postgres://job_tracker:${password}@localhost:5434/job_tracker`,
    'APP_ORIGIN=http://localhost:5173',
    'PORT=4000',
  ];
  // 600: only this user can read it.
  writeFileSync('.env', lines.join('\n') + '\n', { mode: 0o600, flag: 'wx' });
  console.log('Created .env with a random database password.');
}

if (existsSync('.git')) {
  execFileSync('git', ['config', 'core.hooksPath', '.githooks']);
  console.log('Turned on the pre-commit secret check.');
}
