export type Mail = { to: string; subject: string; text: string };
export type SendMail = (mail: Mail) => Promise<void>;

/**
 * Sends from a Gmail account through the script in scripts/gmail.gs. It is called over the web,
 * because Render's free plan blocks the usual email ports.
 */
export function gmail(scriptUrl: string, secret: string): SendMail {
  return async (mail) => {
    const response = await fetch(scriptUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...mail, secret }),
      signal: AbortSignal.timeout(30_000),
    });
    // Google answers 200 with a web page even when the script fails, so only the script's own reply counts.
    const reply = (await response.json().catch(() => null)) as { ok?: unknown; reason?: unknown } | null;
    if (reply?.ok === true) return;
    throw new Error(
      reply?.reason === 'wrong secret'
        ? 'The Gmail script has a different secret'
        : `The Gmail script failed with status ${response.status}`,
    );
  };
}

/** For development: shows the email in the terminal. Never use it on a public server, as it prints reset links. */
export const printMail: SendMail = ({ to, subject, text }) => {
  console.log(`\nEmail to ${to}: ${subject}\n\n${text}\n`);
  return Promise.resolve();
};
