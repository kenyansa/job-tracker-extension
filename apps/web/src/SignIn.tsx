import { Me, SignUpRules } from '@job-tracker/contracts';
import { messageOf, request } from '@job-tracker/contracts/client';
import { type SubmitEvent, useEffect, useState } from 'react';

export function SignIn({ onSignedIn }: { onSignedIn: (email: string) => void }) {
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [inviteRequired, setInviteRequired] = useState(false);

  useEffect(() => {
    if (!creating) return;
    request('/api/auth/register', SignUpRules).then(
      (rules) => setInviteRequired(rules.inviteRequired),
      (reason: unknown) => setError(messageOf(reason)),
    );
  }, [creating]);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const { email } = await request(`/api/auth/${creating ? 'register' : 'login'}`, Me, {
        method: 'POST',
        body: {
          email: form.get('email'),
          password: form.get('password'),
          ...(creating && inviteRequired && { inviteCode: form.get('inviteCode') }),
        },
      });
      onSignedIn(email);
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-6 p-6">
      <header className="grid gap-3">
        <img src="/icon.svg" alt="" className="size-12" />
        <h1 className="text-2xl font-semibold tracking-tight">
          {creating ? 'Create your account' : 'Sign in to Job Tracker'}
        </h1>
        <p className="text-muted">Save job posts from any page and follow each application.</p>
      </header>
      <form className="grid gap-4" onSubmit={submit}>
        <label className="grid gap-1 text-sm font-medium">
          Email
          <input className="field" name="email" type="email" autoComplete="email" required />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Password
          <input
            className="field"
            name="password"
            type="password"
            autoComplete={creating ? 'new-password' : 'current-password'}
            minLength={12}
            aria-describedby={creating ? 'password-help' : undefined}
            required
          />
        </label>
        {creating && (
          <p id="password-help" className="-mt-3 text-sm text-muted">
            At least 12 characters.
          </p>
        )}
        {creating && inviteRequired && (
          <label className="grid gap-1 text-sm font-medium">
            Invite code
            <input className="field" name="inviteCode" autoComplete="off" maxLength={200} required />
          </label>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <button className="btn-primary" disabled={busy}>
          {creating ? 'Create account' : 'Sign in'}
        </button>
      </form>
      <button
        className="cursor-pointer justify-self-start text-sm text-accent underline underline-offset-4"
        onClick={() => {
          setCreating(!creating);
          setError('');
        }}
      >
        {creating ? 'I already have an account' : 'Create an account'}
      </button>
      <a className="justify-self-start text-sm text-muted underline underline-offset-4" href="/privacy.html">
        Privacy policy
      </a>
    </main>
  );
}
