import { Job, SavedJob, statuses } from '@job-tracker/contracts';
import { messageOf, request, send } from '@job-tracker/contracts/client';
import { type SubmitEvent, useState } from 'react';
import { Dialog } from './Dialog.tsx';
import { statusNames } from './statusNames.ts';

type Props = {
  /** null adds a new job. */
  job: Job | null;
  onClose: () => void;
  onSaved: (job: Job) => void;
  onDeleted: (id: string) => void;
};

const fields = [
  { name: 'title', label: 'Job title', type: 'text', max: 200, required: true },
  { name: 'company', label: 'Company', type: 'text', max: 200, required: false },
  { name: 'location', label: 'Location', type: 'text', max: 200, required: false },
  { name: 'salary', label: 'Salary', type: 'text', max: 200, required: false },
  { name: 'url', label: 'Link to the job post', type: 'url', max: 2048, required: false },
] as const;

export function JobDialog({ job, onClose, onSaved, onDeleted }: Props) {
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  }

  function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const body = { ...values, url: values.url || null };
    void run(async () => {
      if (job) {
        onSaved(await request(`/api/jobs/${job.id}`, Job, { method: 'PATCH', body }));
        return;
      }
      const result = await request('/api/jobs', SavedJob, { method: 'POST', body });
      if (result.created) onSaved(result.job);
      else {
        setError(`You already saved this link as “${result.job.title}”.`);
        setBusy(false);
      }
    });
  }

  return (
    <Dialog title={job ? 'Edit job' : 'Add job'} onClose={onClose}>
      <form className="grid gap-3" onSubmit={save}>
        {fields.map(({ name, label, type, max, required }) => (
          <label key={name} className="grid gap-1 text-sm font-medium">
            {label}
            <input
              className="field"
              name={name}
              type={type}
              maxLength={max}
              required={required}
              defaultValue={job?.[name] ?? ''}
            />
          </label>
        ))}
        <label className="grid gap-1 text-sm font-medium">
          Status
          <select className="field" name="status" defaultValue={job?.status ?? 'saved'}>
            {statuses.map((status) => (
              <option key={status} value={status}>
                {statusNames[status]}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Notes
          <textarea
            className="field"
            name="notes"
            rows={4}
            maxLength={5000}
            defaultValue={job?.notes ?? ''}
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn-primary" disabled={busy}>
            {job ? 'Save changes' : 'Add job'}
          </button>
          {job && (
            <button
              type="button"
              className="btn ml-auto text-danger"
              disabled={busy}
              onClick={() =>
                asking
                  ? void run(async () => {
                      await send(`/api/jobs/${job.id}`, { method: 'DELETE' });
                      onDeleted(job.id);
                    })
                  : setAsking(true)
              }
            >
              {asking ? 'Delete for good' : 'Delete'}
            </button>
          )}
        </div>
      </form>
    </Dialog>
  );
}
