import pg from 'pg';
import { migrate } from '../src/migrate.ts';

/** Makes an empty database for a test run, next to the development one and never in it. */
export async function scratchDatabase(suffix: string) {
  const base = process.env.DATABASE_URL;
  if (!base) throw new Error('DATABASE_URL is not set. Run npm run setup.');
  if (!/^[a-z0-9_]+$/.test(suffix)) throw new Error('Use only a-z, 0-9 and _ in the name.');
  const name = `job_tracker_test_${suffix}`;

  const admin = new pg.Client({ connectionString: base });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${name}`);

  const url = new URL(base);
  url.pathname = `/${name}`;
  const pool = new pg.Pool({ connectionString: url.href });
  await migrate(pool);

  return {
    pool,
    async drop() {
      await pool.end();
      // Not forced: PostgreSQL waits for the last connections to close, and cutting them off would raise an error.
      await admin.query(`DROP DATABASE IF EXISTS ${name}`);
      await admin.end();
    },
  };
}
