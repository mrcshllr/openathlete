import { expect, test } from '@playwright/test';

import { apiHeaders, createAthlete } from '../../support/api';
import { signIn } from '../../support/browser';
import { API_URL } from '../../support/env';
import { trackPageProblems } from '../../support/page-health';

test.use({ storageState: { cookies: [], origins: [] } });

test('sets up the data fields of the watch, which reads them back', async ({
  page,
  request,
}) => {
  const athlete = await createAthlete(request);
  await signIn(page, athlete);
  const problems = trackPageProblems(page);

  await page.goto('/dashboard/settings?tab=watch');
  await page.locator('#watch-sport').click();
  await page.getByRole('option', { name: 'Trail Running' }).click();
  await page.getByRole('link', { name: /^Data pages/ }).click();

  await page.locator('#watch-field-count').click();
  await page.getByRole('option', { name: '5', exact: true }).click();
  await page.locator('[data-watch-slot="4"]').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByPlaceholder('Search fields').fill('altitude profile');
  await dialog
    .getByRole('option', { name: 'Altitude profile' })
    .first()
    .click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-watch-slot]')).toHaveCount(5);
  await expect(page.locator('[data-watch-slot="4"]')).toHaveAccessibleName(
    /Altitude profile/,
  );

  // Saved under a name, and put in again as a new page
  await page.getByRole('button', { name: 'Save this page' }).click();
  await dialog.getByLabel('Name').fill('Climbing');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await page.locator('[data-watch-preset]').click();
  await dialog.getByRole('button', { name: /^Insert as new pages/ }).click();
  await expect(dialog).toBeHidden();

  // What the watch app asks for when it opens
  await expect(async () => {
    const res = await request.get(`${API_URL}/watch/settings`, {
      headers: apiHeaders(undefined, athlete.accessToken),
    });
    const { sports } = await res.json();
    expect(sports).toHaveLength(1);
    expect(sports[0].sport).toBe('trailRunning');
    const { pages } = sports[0].settings;
    expect(pages.at(-1)).toEqual(pages[0]);
    expect(pages[0].fields).toEqual([
      'heartRate',
      'pace',
      'distance',
      'time',
      'altitudeProfile',
    ]);
  }).toPass({ timeout: 10_000 });
  expect(problems).toEqual([]);
});
