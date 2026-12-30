import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { chromium, expect, test } from '@playwright/test';
import { createAccount } from './helpers.ts';

const folder = resolve('apps/extension/.output-e2e/chrome-mv3');
// Chrome names an unpacked extension after its folder: the first 32 hex digits of a hash, written with a to p.
const extensionId = createHash('sha256')
  .update(folder)
  .digest('hex')
  .slice(0, 32)
  .replace(/./g, (digit) => String.fromCharCode(97 + parseInt(digit, 16)));

const jobPage = 'http://localhost:4100/example-job?utm_source=test';
const jobHtml = `<!doctype html><title>Careers</title><h1>Join us</h1>
<script type="application/ld+json">${JSON.stringify({
  '@type': 'JobPosting',
  title: 'Full-stack Engineer',
  hiringOrganization: { name: 'Acme' },
  jobLocation: { address: { addressLocality: 'Nairobi', addressCountry: 'KE' } },
})}</script>`;

test('connect the extension and save the job on the page', async ({ baseURL }) => {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    baseURL: baseURL ?? '',
    args: [`--disable-extensions-except=${folder}`, `--load-extension=${folder}`],
  });
  try {
    const board = await context.newPage();
    await createAccount(board);
    await board.getByRole('button', { name: 'Browser extension' }).click();
    await board.getByRole('button', { name: 'Get a code' }).click();
    const code = await board.getByRole('dialog').getByRole('status').innerText();

    await context.route(jobPage, (route) => route.fulfill({ contentType: 'text/html', body: jobHtml }));
    const job = await context.newPage();
    await job.goto(jobPage);

    // A test cannot click the toolbar button, so the popup opens in a tab and is told which page is current.
    // The test build may read this page because it shares the API's address.
    const popup = await context.newPage();
    await popup.addInitScript(() => {
      const { tabs } = (
        globalThis as unknown as { chrome: { tabs: { query: (q: object) => Promise<unknown> } } }
      ).chrome;
      const query = tabs.query.bind(tabs);
      tabs.query = () => query({ url: 'http://localhost:4100/example-job*' });
    });
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await popup.getByLabel('Code').fill(code.toLowerCase());
    await popup.getByRole('button', { name: 'Connect' }).click();

    await expect(popup.getByLabel('Job title')).toHaveValue('Full-stack Engineer');
    await expect(popup.getByLabel('Company')).toHaveValue('Acme');
    await expect(popup.getByLabel('Location')).toHaveValue('Nairobi, KE');
    await expect(popup.getByLabel('Link')).toHaveValue('http://localhost:4100/example-job');
    await popup.getByRole('button', { name: 'Save job' }).click();
    await expect(popup.getByRole('status')).toHaveText('Saved to your board.');

    // The code is not asked for again, and the same post is not saved twice.
    await popup.reload();
    await popup.getByRole('button', { name: 'Save job' }).click();
    await expect(popup.getByRole('status')).toHaveText('This job is already on your board.');

    await board.reload();
    await expect(board.getByRole('region', { name: 'Saved' }).getByText('Full-stack Engineer')).toBeVisible();

    // Removing it on the board locks the extension out.
    await board.getByRole('button', { name: 'Browser extension' }).click();
    await board.getByRole('button', { name: 'Disconnect' }).click();
    await expect(board.getByRole('button', { name: 'Disconnect' })).toHaveCount(0);
    await popup.reload();
    await popup.getByRole('button', { name: 'Save job' }).click();
    await expect(popup.getByRole('button', { name: 'Connect' })).toBeVisible();
  } finally {
    await context.close();
  }
});
