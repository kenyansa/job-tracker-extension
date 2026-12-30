import { Connected, NewJob } from '@job-tracker/contracts';
import { ApiError, messageOf, request, send } from '@job-tracker/contracts/client';
import { type SubmitEvent, useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { z } from 'zod';
import { collectPage, type FoundJob, readJob } from '../../lib/page.ts';
import { clearToken, readToken, saveToken } from '../../lib/token.ts';

type State =
  | { name: 'loading' }
  | { name: 'disconnected' }
  | { name: 'ready'; token: string; found: FoundJob | null }
  | { name: 'saved'; token: string; created: boolean };

async function readCurrentPage(): Promise<FoundJob | null> {
  try {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === undefined) return null;
    const [result] = await browser.scripting.executeScript({ target: { tabId: tab.id }, func: collectPage });
    return result?.result ? readJob(result.result) : null;
  } catch {
    // Browser pages and the extension store cannot be read. The person can still type the details.
    return null;
  }
}

async function start(): Promise<State> {
  const token = await readToken();
  return token ? { name: 'ready', token, found: await readCurrentPage() } : { name: 'disconnected' };
}

export function Popup() {
  const [state, setState] = useState<State>({ name: 'loading' });
  useEffect(() => void start().then(setState), []);

  async function disconnect(token: string) {
    await clearToken();
    setState({ name: 'disconnected' });
    // The token is already gone from this browser; the server forgets it too if it can be reached.
    await send(`${__API_URL__}/api/ext/connection`, { method: 'DELETE', token }).catch(() => undefined);
  }

  return (
    <main className="grid gap-4 p-4">
      <header className="flex items-center justify-between gap-3">
        <h1 className="font-semibold">Job Tracker</h1>
        <a
          className="text-sm text-accent underline underline-offset-4"
          href={__APP_URL__}
          target="_blank"
          rel="noreferrer"
        >
          Open board
        </a>
      </header>
      {state.name === 'loading' && <p className="text-sm text-muted">Reading this page…</p>}
      {state.name === 'disconnected' && <Connect onConnected={() => void start().then(setState)} />}
      {state.name === 'ready' && (
        <Save
          token={state.token}
          found={state.found}
          onSaved={(created) => setState({ name: 'saved', token: state.token, created })}
          onRefused={() => void clearToken().then(() => setState({ name: 'disconnected' }))}
        />
      )}
      {state.name === 'saved' && (
        <p role="status" className="rounded-lg border border-line bg-card p-4 text-sm font-medium">
          {state.created ? 'Saved to your board.' : 'This job is already on your board.'}
        </p>
      )}
      {(state.name === 'ready' || state.name === 'saved') && (
        <button
          className="cursor-pointer justify-self-start text-sm text-muted underline underline-offset-4"
          onClick={() => void disconnect(state.token)}
        >
          Disconnect
        </button>
      )}
    </main>
  );
}

function Connect({ onConnected }: { onConnected: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = new FormData(event.currentTarget).get('code');
    setBusy(true);
    setError('');
    try {
      const { token } = await request(`${__API_URL__}/api/ext/connect`, Connected, {
        method: 'POST',
        body: { code },
      });
      await saveToken(token);
      onConnected();
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  }

  return (
    <form className="grid gap-3" onSubmit={submit}>
      <p className="text-sm text-muted">
        On your board, choose <strong className="text-ink">Browser extension</strong> to get a code.
      </p>
      <label className="grid gap-1 text-sm font-medium">
        Code
        <input
          className="field font-mono tracking-widest uppercase"
          name="code"
          maxLength={20}
          autoComplete="off"
          autoFocus
          required
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <button className="btn-primary" disabled={busy}>
        Connect
      </button>
    </form>
  );
}

const fields = [
  { name: 'title', label: 'Job title', type: 'text', max: 200, required: true },
  { name: 'company', label: 'Company', type: 'text', max: 200, required: false },
  { name: 'location', label: 'Location', type: 'text', max: 200, required: false },
  { name: 'salary', label: 'Salary', type: 'text', max: 200, required: false },
  { name: 'url', label: 'Link', type: 'url', max: 2048, required: false },
] as const;

type SaveProps = {
  token: string;
  found: FoundJob | null;
  onSaved: (created: boolean) => void;
  onRefused: () => void;
};

function Save({ token, found, onSaved, onRefused }: SaveProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    const job = NewJob.safeParse({ ...values, url: values.url || null });
    if (!job.success) {
      setError(job.error.issues[0]?.message ?? 'Check what you entered.');
      setBusy(false);
      return;
    }
    try {
      const { created } = await request(`${__API_URL__}/api/ext/jobs`, z.object({ created: z.boolean() }), {
        method: 'POST',
        body: job.data,
        token,
      });
      onSaved(created);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 401) return onRefused();
      setError(messageOf(reason));
      setBusy(false);
    }
  }

  return (
    <form className="grid gap-3" onSubmit={submit}>
      {!found && (
        <p className="text-sm text-muted">This page cannot be read. Type the job details instead.</p>
      )}
      {fields.map(({ name, label, type, max, required }) => (
        <label key={name} className="grid gap-1 text-sm font-medium">
          {label}
          <input
            className="field"
            name={name}
            type={type}
            maxLength={max}
            required={required}
            defaultValue={found?.[name] ?? ''}
          />
        </label>
      ))}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <button className="btn-primary" disabled={busy}>
        Save job
      </button>
    </form>
  );
}
