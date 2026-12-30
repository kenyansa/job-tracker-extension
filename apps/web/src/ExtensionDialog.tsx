import { type Connection, ConnectionList, PairingCode } from '@job-tracker/contracts';
import { messageOf, request, send } from '@job-tracker/contracts/client';
import { useEffect, useState } from 'react';
import { Dialog } from './Dialog.tsx';

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const loadConnections = () => request('/api/connections', ConnectionList).then((list) => list.connections);

export function ExtensionDialog({ onClose }: { onClose: () => void }) {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const load = () =>
      loadConnections().then(setConnections, (reason: unknown) => setError(messageOf(reason)));
    void load();
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  async function run(action: () => Promise<void>) {
    setError('');
    try {
      await action();
    } catch (reason) {
      setError(messageOf(reason));
    }
  }

  return (
    <Dialog title="Browser extension" onClose={onClose}>
      <p className="text-sm text-muted">
        Get a code, then type it into the extension. It works once and lasts 10 minutes.
      </p>
      {code ? (
        <output className="rounded-lg border border-line bg-page p-4 text-center font-mono text-2xl tracking-widest">
          {code}
        </output>
      ) : (
        <button
          className="btn-primary justify-self-start"
          onClick={() =>
            void run(async () => {
              setCode((await request('/api/pairing-code', PairingCode, { method: 'POST' })).code);
            })
          }
        >
          Get a code
        </button>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {connections.length > 0 && (
        <section className="grid gap-2">
          <h3 className="text-sm font-semibold">Connected browsers</h3>
          <ul className="grid gap-2">
            {connections.map(({ id, createdAt, lastUsedAt }) => (
              <li key={id} className="flex items-center justify-between gap-3 text-sm">
                <span>
                  Connected {dateTime.format(new Date(createdAt))}
                  <span className="block text-muted">
                    {lastUsedAt ? `Last used ${dateTime.format(new Date(lastUsedAt))}` : 'Not used yet'}
                  </span>
                </span>
                <button
                  className="btn"
                  onClick={() =>
                    void run(async () => {
                      await send(`/api/connections/${id}`, { method: 'DELETE' });
                      setConnections(await loadConnections());
                    })
                  }
                >
                  Disconnect
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Dialog>
  );
}
