import type { Job, JobPatch, NewJob } from '@job-tracker/contracts';
import type { Pool } from 'pg';
import { HttpError } from './errors.ts';

// Every query here takes the signed-in user, so nobody can reach another person's jobs.
type Row = Omit<Job, 'createdAt' | 'updatedAt'> & { createdAt: Date; updatedAt: Date };

const columns = `id, title, company, location, salary, url, status, notes,
  created_at AS "createdAt", updated_at AS "updatedAt"`;
const editable = ['title', 'company', 'location', 'salary', 'url', 'status', 'notes'] as const;

const isDuplicate = (error: unknown) => (error as { code?: string }).code === '23505';

export async function listJobs(pool: Pool, userId: string) {
  const { rows } = await pool.query<Row>(
    `SELECT ${columns} FROM jobs WHERE user_id = $1 ORDER BY created_at DESC, id`,
    [userId],
  );
  return rows;
}

/** Adds a job. A link that is already saved gives back the saved job, unchanged. */
export async function addJob(pool: Pool, userId: string, job: NewJob) {
  const added = await pool.query<Row>(
    `INSERT INTO jobs (user_id, ${editable.join(', ')}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (user_id, url) DO NOTHING RETURNING ${columns}`,
    [userId, ...editable.map((name) => job[name])],
  );
  if (added.rows[0]) return { job: added.rows[0], created: true };
  const saved = await pool.query<Row>(`SELECT ${columns} FROM jobs WHERE user_id = $1 AND url = $2`, [
    userId,
    job.url,
  ]);
  if (!saved.rows[0]) throw new HttpError(409, 'That job was just deleted. Save it again.');
  return { job: saved.rows[0], created: false };
}

export async function changeJob(pool: Pool, userId: string, id: string, patch: JobPatch) {
  const names = editable.filter((name) => patch[name] !== undefined);
  const changes = names.map((name, index) => `${name} = $${index + 3}`).join(', ');
  try {
    const { rows } = await pool.query<Row>(
      `UPDATE jobs SET ${changes}, updated_at = now() WHERE user_id = $1 AND id = $2 RETURNING ${columns}`,
      [userId, id, ...names.map((name) => patch[name])],
    );
    if (!rows[0]) throw new HttpError(404, 'This job no longer exists.');
    return rows[0];
  } catch (error) {
    if (isDuplicate(error)) throw new HttpError(409, 'Another saved job already has this link.');
    throw error;
  }
}

export async function deleteJob(pool: Pool, userId: string, id: string) {
  const { rowCount } = await pool.query('DELETE FROM jobs WHERE user_id = $1 AND id = $2', [userId, id]);
  if (!rowCount) throw new HttpError(404, 'This job no longer exists.');
}
