import pg from 'pg';
import { readConfig } from '../src/config.ts';
import { migrate } from '../src/migrate.ts';

const pool = new pg.Pool({ connectionString: readConfig().DATABASE_URL });
try {
  const applied = await migrate(pool);
  console.log(applied.length > 0 ? `Applied ${applied.join(', ')}.` : 'The database is up to date.');
} finally {
  await pool.end();
}
