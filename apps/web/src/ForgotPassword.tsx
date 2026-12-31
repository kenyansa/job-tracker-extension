import { messageOf, send } from '@job-tracker/contracts/client';
import { type SubmitEvent, useState } from 'react';
import { Welcome } from './Welcome.tsx';

export function ForgotPassword({ onBack }: { onBack: () => void }) {
  const [state, setState] = useState<'asking' | 'busy' | 'sent'>('asking');
  const [error, setError] = useState('');

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = new FormData(event.currentTarget).get('email');
    setState('busy');
    setError('');
    try {
      await send('/api/auth/forgot', { method: 'POST', body: { email } });
      setState('sent');
    } catch (reason) {
      setError(messageOf(reason));
      setState('asking');
    }
  }

  return (
    <Welcome title="Reset your password" text="We will email you a link to choose a new one.">
      {state === 'sent' ? (
        <p role="status" className="rounded-lg border border-line bg-card p-4 text-sm">
          If that email has an account, a link is on its way. It works once and lasts an hour. Check your spam
          folder if you cannot see it.
        </p>
      ) : (
        <form className="grid gap-4" onSubmit={submit}>
          <label className="grid gap-1 text-sm font-medium">
            Email
            <input className="field" name="email" type="email" autoComplete="email" required />
          </label>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <button className="btn-primary" disabled={state === 'busy'}>
            Email me a link
          </button>
        </form>
      )}
      <button
        className="cursor-pointer justify-self-start text-sm text-accent underline underline-offset-4"
        onClick={onBack}
      >
        Back to sign in
      </button>
    </Welcome>
  );
}
