import { expect, test } from '@playwright/test';
import { createAccount } from './helpers.ts';

test('add, move, search and delete a job', async ({ page }) => {
  await createAccount(page);

  await page.getByRole('button', { name: 'Add job' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Job title').fill('Frontend Engineer');
  await dialog.getByLabel('Company').fill('Acme');
  await dialog.getByRole('button', { name: 'Add job' }).click();

  const saved = page.getByRole('region', { name: 'Saved' });
  const applied = page.getByRole('region', { name: 'Applied' });
  await expect(saved.getByText('Frontend Engineer')).toBeVisible();

  await page.getByLabel('Status of Frontend Engineer').selectOption('applied');
  await expect(applied.getByText('Frontend Engineer')).toBeVisible();
  await page.reload();
  await expect(applied.getByText('Frontend Engineer')).toBeVisible();

  await page.getByLabel('Search jobs').fill('nothing like this');
  await expect(applied.getByRole('listitem')).toHaveCount(0);
  await page.getByLabel('Search jobs').fill('acme front');
  await expect(applied.getByRole('listitem')).toHaveCount(1);

  await applied.getByRole('button', { name: 'Frontend Engineer' }).click();
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await dialog.getByRole('button', { name: 'Delete for good' }).click();
  await expect(page.getByRole('heading', { name: 'No jobs yet' })).toBeVisible();
});

test('sign out, then sign in again', async ({ page }) => {
  const email = await createAccount(page);
  await page.getByRole('button', { name: 'Sign out' }).click();

  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('the wrong password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toHaveText('Wrong email or password.');

  await page.getByLabel('Password').fill('made-up test password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(email)).toBeVisible();
});

test('scripts on the page cannot read the session', async ({ page }) => {
  await createAccount(page);
  expect(await page.evaluate(() => document.cookie + JSON.stringify({ ...localStorage }))).toBe('{}');
});

test('delete the account', async ({ page }) => {
  const email = await createAccount(page);
  await page.getByRole('button', { name: 'Account' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Password').fill('the wrong password');
  await dialog.getByRole('button', { name: 'Delete my account' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Wrong password.');
  await dialog.getByLabel('Password').fill('made-up test password');
  await dialog.getByRole('button', { name: 'Delete my account' }).click();

  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('made-up test password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toHaveText('Wrong email or password.');
});

test('read the privacy policy without an account', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Privacy policy' }).click();
  await expect(page.getByRole('heading', { name: 'Privacy policy' })).toBeVisible();
});

test('reset a forgotten password', async ({ page, request }) => {
  const email = await createAccount(page);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('button', { name: 'I forgot my password' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Email me a link' }).click();
  await expect(page.getByRole('status')).toContainText('a link is on its way');

  let link = '';
  await expect(async () => {
    const mails = (await (await request.get('/test/mails')).json()) as { to: string; text: string }[];
    link = /http\S+#reset=\S+/.exec(mails.find((mail) => mail.to === email)?.text ?? '')?.[0] ?? '';
    expect(link).not.toBe('');
  }).toPass();

  await page.goto(link);
  await page.getByLabel('New password').fill('a new made-up password');
  expect(page.url()).not.toContain('reset');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByRole('status')).toContainText('Your password is changed');

  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('a new made-up password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(email)).toBeVisible();
});
