import { Me, SignUpRules } from '@job-tracker/contracts';
import { messageOf, request } from '@job-tracker/contracts/client';
import { type SubmitEvent, useEffect, useState } from 'react';
import { ForgotPassword } from './ForgotPassword.tsx';
import { Welcome } from './Welcome.tsx';

type Props = { notice?: string | undefined; onSignedIn: (email: string) => void };

export function SignIn({ notice, onSignedIn }: Props) {
  const [creating, setCreating] = useState(false);
  const [forgot, setForgot] = useState(false);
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

  if (forgot) return <ForgotPassword onBack={() => setForgot(false)} />;

  return (
    <Welcome
      title={creating ? 'Create your account' : 'Sign in to Job Tracker'}
      text="Save job posts from any page and follow each application."
    >
      {notice && !creating && (
        <p role="status" className="rounded-lg border border-line bg-card p-4 text-sm">
          {notice}
        </p>
      )}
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
      {!creating && (
        <button
          className="cursor-pointer justify-self-start text-sm text-accent underline underline-offset-4"
          onClick={() => {
            setForgot(true);
            setError('');
          }}
        >
          I forgot my password
        </button>
      )}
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
    </Welcome>
  );
}
