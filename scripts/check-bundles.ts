// Anyone can read the dashboard and extension files, so fail if a server secret was built into them.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const folders = ['apps/web/dist', 'apps/extension/.output'];
const secrets = ['POSTGRES_PASSWORD', 'DATABASE_URL'].map((name) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set, so there is nothing to compare with.`);
  return { name, value };
});
const patterns = [
  { name: 'a database address', pattern: /postgres(ql)?:\/\//i },
  { name: 'a private key', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
];

let checked = 0;
const problems: string[] = [];
for (const folder of folders) {
  if (!existsSync(folder)) throw new Error(`${folder} is missing. Run npm run build first.`);
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    const content = readFileSync(path, 'latin1');
    checked++;
    for (const { name, value } of secrets) if (content.includes(value)) problems.push(`${path}: ${name}`);
    for (const { name, pattern } of patterns) if (pattern.test(content)) problems.push(`${path}: ${name}`);
  }
}

if (problems.length > 0) {
  console.error(`Secrets found in public files:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`No secrets in ${checked} built files.`);
