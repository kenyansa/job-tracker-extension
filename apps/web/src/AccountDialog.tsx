import { messageOf, send } from '@job-tracker/contracts/client';
import { type SubmitEvent, useState } from 'react';
import { Dialog } from './Dialog.tsx';

type Props = { email: string; onClose: () => void; onDeleted: () => void };

export function AccountDialog({ email, onClose, onDeleted }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = new FormData(event.currentTarget).get('password');
    setBusy(true);
    setError('');
    try {
      await send('/api/me', { method: 'DELETE', body: { password } });
      onDeleted();
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  }

  return (
    <Dialog title="Account" onClose={onClose}>
      <p className="text-sm text-muted">
        Signed in as {email}.{' '}
        <a className="text-accent underline underline-offset-4" href="/privacy.html">
          Privacy policy
        </a>
      </p>
      <form className="grid gap-3 border-t border-line pt-4" onSubmit={submit}>
        <h3 className="text-sm font-semibold">Delete account</h3>
        <p className="text-sm text-muted">
          This deletes your account, every job on your board and all connected browsers. It cannot be undone.
        </p>
        <label className="grid gap-1 text-sm font-medium">
          Password
          <input
            className="field"
            name="password"
            type="password"
            autoComplete="current-password"
            maxLength={200}
            required
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <button className="btn justify-self-start text-danger" disabled={busy}>
          Delete my account
        </button>
      </form>
    </Dialog>
  );
}
