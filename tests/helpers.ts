import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';

/** Makes an account through the sign-up page, so each test starts with an empty board. */
export async function createAccount(page: Page) {
  const email = `${randomUUID()}@example.com`;
  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('made-up test password');
  await page.getByLabel('Invite code').fill('made-up-invite-code');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'No jobs yet' })).toBeVisible();
  return email;
}
