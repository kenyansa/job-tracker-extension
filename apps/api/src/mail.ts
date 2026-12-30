export type Mail = { to: string; subject: string; text: string };
export type SendMail = (mail: Mail) => Promise<void>;

/** Sends through Brevo's web API, because Render's free plan blocks the usual email ports. */
export function brevo(apiKey: string, from: string): SendMail {
  return async ({ to, subject, text }) => {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: 'Job Tracker', email: from },
        to: [{ email: to }],
        subject,
        // Text only, so there is nothing for a tracking image to hide in.
        textContent: text,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    // Brevo's reply can quote the address, so only the status is passed on.
    if (!response.ok) throw new Error(`Brevo refused the email with status ${response.status}`);
  };
}

/** For development: shows the email in the terminal. Never use it on a public server, as it prints reset links. */
export const printMail: SendMail = ({ to, subject, text }) => {
  console.log(`\nEmail to ${to}: ${subject}\n\n${text}\n`);
  return Promise.resolve();
};
