import { messageOf, send } from '@job-tracker/contracts/client';
import { type SubmitEvent, useEffect, useState } from 'react';
import { Welcome } from './Welcome.tsx';

type Props = { token: string; onDone: () => void; onCancel: () => void };

export function ResetPassword({ token, onDone, onCancel }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Takes the link's secret out of the address bar and history.
  useEffect(() => history.replaceState(null, '', '/'), []);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = new FormData(event.currentTarget).get('password');
    setBusy(true);
    setError('');
    try {
      await send('/api/auth/reset', { method: 'POST', body: { token, password } });
      onDone();
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  }

  return (
    <Welcome title="Choose a new password" text="This signs you out everywhere else.">
      <form className="grid gap-4" onSubmit={submit}>
        <label className="grid gap-1 text-sm font-medium">
          New password
          <input
            className="field"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={200}
            aria-describedby="password-help"
            required
          />
        </label>
        <p id="password-help" className="-mt-3 text-sm text-muted">
          At least 12 characters.
        </p>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <button className="btn-primary" disabled={busy}>
          Change password
        </button>
      </form>
      <button
        className="cursor-pointer justify-self-start text-sm text-accent underline underline-offset-4"
        onClick={onCancel}
      >
        Back to sign in
      </button>
    </Welcome>
  );
}
