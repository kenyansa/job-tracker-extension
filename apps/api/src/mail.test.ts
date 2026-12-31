import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, expect, it, vi } from 'vitest';
import { gmail } from './mail.ts';

const url = 'https://script.google.com/macros/s/made-up/exec';
const mail = { to: 'someone@example.com', subject: 'Hello', text: 'A message' };
const code = readFileSync(new URL('../../../scripts/gmail.gs', import.meta.url), 'utf8');

/** Runs the real script with stand-ins for Google's services, and answers fetch with its reply. */
function useScript(expected: string | null) {
  const sent: unknown[] = [];
  const google = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => expected }) },
    MailApp: { sendEmail: (message: unknown) => sent.push(message) },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text: string) => ({ setMimeType: () => text }),
    },
  };
  vi.stubGlobal('fetch', (_url: string, { body }: { body: string }) =>
    Promise.resolve(
      new Response(
        runInNewContext(`${code}; doPost(event)`, {
          ...google,
          event: { postData: { contents: body } },
        }) as string,
      ),
    ),
  );
  return sent;
}
afterEach(() => vi.unstubAllGlobals());

it('sends through the Gmail script with the right secret', async () => {
  const sent = useScript('made-up-mail-secret');
  await gmail(url, 'made-up-mail-secret')(mail);
  expect(sent).toEqual([{ to: mail.to, subject: mail.subject, body: mail.text, name: 'Job Tracker' }]);
});

it('sends nothing when the secret is wrong or was never set', async () => {
  for (const expected of ['another secret', null]) {
    const sent = useScript(expected);
    await expect(gmail(url, 'made-up-mail-secret')(mail)).rejects.toThrow(/different secret/);
    expect(sent).toEqual([]);
  }
});

it("notices when Google answers with an error page instead of the script's reply", async () => {
  vi.stubGlobal('fetch', () => Promise.resolve(new Response('<html>Error</html>', { status: 200 })));
  await expect(gmail(url, 'made-up-mail-secret')(mail)).rejects.toThrow(/failed with status 200/);
});
