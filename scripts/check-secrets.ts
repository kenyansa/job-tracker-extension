// Scans files for secrets: everything Git would include, or with --staged exactly what is about to be committed.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';

const staged = process.argv.includes('--staged');
const git = (...args: string[]) => execFileSync('git', args, { maxBuffer: 64 * 1024 * 1024 });

const files = git(
  ...(staged
    ? ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z']
    : ['ls-files', '--cached', '--others', '--exclude-standard', '-z']),
)
  .toString()
  .split('\0')
  .filter((file) => file !== '' && (staged || existsSync(file)));

const forbidden = files.filter((file) => {
  const name = basename(file);
  return (/^\.env(\..+)?$/.test(name) && name !== '.env.example') || /\.(pem|key|p12|pfx)$/.test(name);
});
if (forbidden.length > 0) {
  console.error(`These files hold secrets and must not be committed:\n  ${forbidden.join('\n  ')}`);
  process.exit(1);
}

if (files.length > 0) {
  // A copy, because the staged version of a file can differ from the one on disk.
  const copy = mkdtempSync(join(tmpdir(), 'secret-check-'));
  try {
    for (const file of files) {
      const target = join(copy, file);
      mkdirSync(dirname(target), { recursive: true });
      if (staged) writeFileSync(target, git('show', `:${file}`));
      else copyFileSync(file, target);
    }
    execFileSync(
      resolve('node_modules/.bin/secretlint'),
      ['--maskSecrets', '--secretlintrc', resolve('.secretlintrc.json'), '**/*', '**/.*', '**/.*/**/*'],
      { cwd: copy, stdio: 'inherit' },
    );
  } catch {
    console.error('Secret check failed. Remove the secret, and replace it if it was ever pushed.');
    process.exitCode = 1;
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}
if (!process.exitCode) console.log(`No secrets found in ${files.length} files.`);
