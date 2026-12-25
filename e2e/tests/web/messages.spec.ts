import { expect, test } from '@playwright/test';

import { apiHeaders, createAthlete } from '../../support/api';
import { signIn } from '../../support/browser';
import { API_URL } from '../../support/env';

test.use({ storageState: { cookies: [], origins: [] } });

// A user without conversations is offered to start one: the page used to
// start an empty one by itself, which came back after each deletion
test('the page starts no conversation by itself', async ({ page, request }) => {
  const athlete = await createAthlete(request);
  await signIn(page, athlete);
  const threads = async () => {
    const response = await request.get(`${API_URL}/messages/threads`, {
      headers: apiHeaders(undefined, athlete.accessToken),
    });
    return ((await response.json()) as unknown[]).length;
  };

  await page.goto('/dashboard/messages');
  await expect(page.getByText('0 conversations')).toBeVisible();
  const empty = page.locator('[data-messages-empty]');
  await expect(empty).toBeVisible();

  await page.getByRole('button', { name: 'Unread' }).click();
  await expect(page.getByText('No unread conversations')).toBeVisible();
  await page.getByRole('button', { name: 'All' }).click();
  await page.waitForLoadState('networkidle');
  expect(await threads()).toBe(0);

  await empty.getByRole('button', { name: 'New conversation' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

// A user alone on the instance writes in a conversation with nobody else in
// it: they must be able to delete it, and it must stay gone (#134)
test('the last conversation can be deleted', async ({ page, request }) => {
  const athlete = await createAthlete(request);
  const headers = apiHeaders(undefined, athlete.accessToken);
  await signIn(page, athlete);
  const threads = async () => {
    const response = await request.get(`${API_URL}/messages/threads`, {
      headers,
    });
    return (await response.json()) as { messageThreadId: number }[];
  };

  const me = (await (
    await request.get(`${API_URL}/user/me`, { headers })
  ).json()) as { userId: number };
  const created = await request.post(`${API_URL}/messages/threads`, {
    headers,
    data: { title: 'Notes', participantUserIds: [me.userId] },
  });
  expect(created.ok()).toBe(true);
  const [first] = await threads();
  const sent = await request.post(`${API_URL}/messages/messages`, {
    headers,
    data: { messageThreadId: first.messageThreadId, content: 'Into the void' },
  });
  expect(sent.ok()).toBe(true);

  await page.goto('/dashboard/messages');
  // In the conversation, and as its last message in the list
  await expect(page.getByText('Into the void')).toHaveCount(2);
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Delete', exact: true })
    .click();

  await expect(page.getByText('Into the void')).toHaveCount(0);
  await expect(page.locator('[data-messages-empty]')).toBeVisible();
  await page.reload();
  await expect(page.getByText('0 conversations')).toBeVisible();
  expect(await threads()).toHaveLength(0);
});
