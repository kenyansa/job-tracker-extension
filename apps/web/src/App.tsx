import { Me } from '@job-tracker/contracts';
import { ApiError, messageOf, request } from '@job-tracker/contracts/client';
import { useEffect, useState } from 'react';
import { Board } from './Board.tsx';
import { ResetPassword } from './ResetPassword.tsx';
import { SignIn } from './SignIn.tsx';

type State =
  | { name: 'loading' }
  | { name: 'resetting'; token: string }
  | { name: 'signed-out'; notice?: string }
  | { name: 'signed-in'; email: string }
  | Failure;
type Failure = { name: 'failed'; message: string };

const loadMe = (): Promise<State> =>
  request('/api/me', Me).then(
    ({ email }) => ({ name: 'signed-in', email }),
    (error: unknown) =>
      error instanceof ApiError && error.status === 401
        ? { name: 'signed-out' }
        : { name: 'failed', message: messageOf(error) },
  );

/** The secret from a password reset link, if the page was opened with one. */
const resetToken = () => /^#reset=([\w-]+)$/.exec(location.hash)?.[1];

export function App() {
  const [state, setState] = useState<State>(() => {
    const token = resetToken();
    return token ? { name: 'resetting', token } : { name: 'loading' };
  });
  const loading = state.name === 'loading';
  useEffect(() => {
    if (loading) void loadMe().then(setState);
  }, [loading]);
  useEffect(() => {
    // Opening a reset link in a tab that already shows the dashboard does not load the page again.
    const onHash = () => {
      const token = resetToken();
      if (token) setState({ name: 'resetting', token });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  switch (state.name) {
    case 'loading':
      return <p className="p-8 text-muted">Loading…</p>;
    case 'failed':
      return (
        <main className="grid justify-items-start gap-3 p-8">
          <p role="alert">{state.message}</p>
          <button className="btn" onClick={() => void loadMe().then(setState)}>
            Try again
          </button>
        </main>
      );
    case 'resetting':
      return (
        <ResetPassword
          key={state.token}
          token={state.token}
          onDone={() =>
            setState({ name: 'signed-out', notice: 'Your password is changed. Sign in with the new one.' })
          }
          onCancel={() => setState({ name: 'loading' })}
        />
      );
    case 'signed-out':
      return <SignIn notice={state.notice} onSignedIn={(email) => setState({ name: 'signed-in', email })} />;
    case 'signed-in':
      return <Board email={state.email} onSignedOut={() => setState({ name: 'signed-out' })} />;
  }
}
