import { Me } from '@job-tracker/contracts';
import { ApiError, messageOf, request } from '@job-tracker/contracts/client';
import { useEffect, useState } from 'react';
import { Board } from './Board.tsx';
import { SignIn } from './SignIn.tsx';

type State = { name: 'loading' } | { name: 'signed-out' } | { name: 'signed-in'; email: string } | Failure;
type Failure = { name: 'failed'; message: string };

const loadMe = (): Promise<State> =>
  request('/api/me', Me).then(
    ({ email }) => ({ name: 'signed-in', email }),
    (error: unknown) =>
      error instanceof ApiError && error.status === 401
        ? { name: 'signed-out' }
        : { name: 'failed', message: messageOf(error) },
  );

export function App() {
  const [state, setState] = useState<State>({ name: 'loading' });
  useEffect(() => void loadMe().then(setState), []);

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
    case 'signed-out':
      return <SignIn onSignedIn={(email) => setState({ name: 'signed-in', email })} />;
    case 'signed-in':
      return <Board email={state.email} onSignedOut={() => setState({ name: 'signed-out' })} />;
  }
}
