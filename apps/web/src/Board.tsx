import { Job, JobList, type Status, statuses } from '@job-tracker/contracts';
import { ApiError, messageOf, request, send } from '@job-tracker/contracts/client';
import { useCallback, useEffect, useState } from 'react';
import { AccountDialog } from './AccountDialog.tsx';
import { ExtensionDialog } from './ExtensionDialog.tsx';
import { JobDialog } from './JobDialog.tsx';
import { statusNames } from './statusNames.ts';

type Open = { name: 'job'; job: Job | null } | { name: 'extension' } | { name: 'account' } | null;

const savedOn = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

export function Board({ email, onSignedOut }: { email: string; onSignedOut: () => void }) {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<Open>(null);
  const [error, setError] = useState('');

  const fail = useCallback(
    (reason: unknown) => {
      if (reason instanceof ApiError && reason.status === 401) onSignedOut();
      else setError(messageOf(reason));
    },
    [onSignedOut],
  );

  useEffect(() => {
    const load = () =>
      request('/api/jobs', JobList).then((list) => {
        setJobs(list.jobs);
        setError('');
      }, fail);
    void load();
    // Jobs saved with the extension appear when the person comes back to this tab.
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [fail]);

  const keep = (job: Job) =>
    setJobs((list) =>
      list?.some((each) => each.id === job.id)
        ? list.map((each) => (each.id === job.id ? job : each))
        : [job, ...(list ?? [])],
    );

  async function move(job: Job, status: Status) {
    setError('');
    try {
      keep(await request(`/api/jobs/${job.id}`, Job, { method: 'PATCH', body: { status } }));
    } catch (reason) {
      fail(reason);
    }
  }

  async function signOut() {
    try {
      await send('/api/auth/logout', { method: 'POST' });
      onSignedOut();
    } catch (reason) {
      fail(reason);
    }
  }

  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (jobs ?? []).filter((job) => {
    const content = `${job.title} ${job.company} ${job.location} ${job.notes}`.toLowerCase();
    return words.every((word) => content.includes(word));
  });

  return (
    <div className="mx-auto grid max-w-[90rem] gap-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center gap-3">
        <img src="/icon.svg" alt="" className="size-8" />
        <h1 className="text-xl font-semibold tracking-tight">Job Tracker</h1>
        <span className="ml-auto text-sm text-muted">{email}</span>
        <button className="btn" onClick={() => setOpen({ name: 'account' })}>
          Account
        </button>
        <button className="btn" onClick={() => void signOut()}>
          Sign out
        </button>
      </header>

      <div className="flex flex-wrap gap-3">
        <input
          className="field max-w-sm flex-1 basis-56"
          type="search"
          aria-label="Search jobs"
          placeholder="Search title, company or notes"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <button className="btn-primary" onClick={() => setOpen({ name: 'job', job: null })}>
          Add job
        </button>
        <button className="btn" onClick={() => setOpen({ name: 'extension' })}>
          Browser extension
        </button>
      </div>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {jobs === null ? (
        !error && <p className="text-muted">Loading jobs…</p>
      ) : jobs.length === 0 ? (
        <section className="grid justify-items-start gap-2 rounded-lg border border-dashed border-line p-8">
          <h2 className="font-semibold">No jobs yet</h2>
          <p className="max-w-prose text-muted">
            Connect the browser extension and save a job from the page you are reading, or add one by hand.
          </p>
        </section>
      ) : (
        <main className="grid items-start gap-4 md:grid-cols-3 xl:grid-cols-5">
          {statuses.map((status) => {
            const column = shown.filter((job) => job.status === status);
            return (
              <section key={status} aria-labelledby={`${status}-heading`} className="grid min-w-0 gap-2">
                <h2
                  id={`${status}-heading`}
                  className="flex items-baseline gap-2 border-b border-line pb-2 text-sm font-semibold"
                >
                  {statusNames[status]}
                  <span className="font-normal text-muted tabular-nums">{column.length}</span>
                </h2>
                <ul className="grid gap-2">
                  {column.map((job) => (
                    <li key={job.id} className="grid min-w-0 gap-2 rounded-lg border border-line bg-card p-3">
                      <button
                        className="cursor-pointer text-left font-medium wrap-anywhere hover:underline"
                        onClick={() => setOpen({ name: 'job', job })}
                      >
                        {job.title}
                      </button>
                      <p className="text-sm wrap-anywhere text-muted">
                        {[job.company, job.location, job.salary].filter(Boolean).join(' · ')}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
                        <select
                          className="rounded-md border border-line bg-card px-2 py-1"
                          aria-label={`Status of ${job.title}`}
                          value={job.status}
                          onChange={(event) => void move(job, event.target.value as Status)}
                        >
                          {statuses.map((option) => (
                            <option key={option} value={option}>
                              {statusNames[option]}
                            </option>
                          ))}
                        </select>
                        {job.url && (
                          <a
                            className="text-accent underline underline-offset-4"
                            href={job.url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Job post
                          </a>
                        )}
                        <time className="ml-auto text-muted" dateTime={job.createdAt}>
                          {savedOn.format(new Date(job.createdAt))}
                        </time>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </main>
      )}

      {open?.name === 'job' && (
        <JobDialog
          job={open.job}
          onClose={() => setOpen(null)}
          onSaved={(job) => {
            keep(job);
            setOpen(null);
          }}
          onDeleted={(id) => {
            setJobs((list) => list?.filter((job) => job.id !== id) ?? null);
            setOpen(null);
          }}
        />
      )}
      {open?.name === 'account' && (
        <AccountDialog email={email} onClose={() => setOpen(null)} onDeleted={onSignedOut} />
      )}
      {open?.name === 'extension' && <ExtensionDialog onClose={() => setOpen(null)} />}
    </div>
  );
}
