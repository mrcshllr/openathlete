import { expect, test } from '@playwright/test';

import { apiHeaders, createAthlete, login } from '../../support/api';
import { API_URL } from '../../support/env';

/** 4.4 km going north: 2.2 km up at about 9 %, then down again */
const hillGpx = `<?xml version="1.0"?><gpx version="1.1" creator="e2e" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="46.020000" lon="11.000000"><name>Summit</name></wpt><trk><name>Hill</name><trkseg>${Array.from(
  { length: 41 },
  (_, step) =>
    `<trkpt lat="${(46 + step * 0.001).toFixed(6)}" lon="11.000000"><ele>${
      1000 + 10 * (step <= 20 ? step : 40 - step)
    }</ele></trkpt>`,
).join('')}</trkseg></trk></gpx>`;

test('a route is imported, gets a waypoint and reaches the watch', async ({
  browser,
  request,
}) => {
  const athlete = await createAthlete(request);
  const tokens = await login(request, athlete.email, athlete.password);
  const headers = apiHeaders(undefined, tokens.accessToken);
  // Its own athlete, not the one the other tests share
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  await page.goto('/auth/login');
  await page.fill('input[name="email"]', athlete.email);
  await page.fill('input[name="password"]', athlete.password);
  await page.click('button[type="submit"]');
  await expect(page).toHaveURL(/\/dashboard/);

  await page.goto('/dashboard/settings?tab=routes');
  await page.locator('[data-route-file]').setInputFiles({
    name: 'hill.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(hillGpx),
  });
  // Open at once, with the file's name and waypoint
  const waypoints = page.locator('[data-route-waypoint]');
  await expect(waypoints).toHaveCount(1);
  await expect(page.locator('#route-name')).toHaveValue('Hill');

  await page.getByRole('button', { name: 'Add a waypoint' }).click();
  await waypoints.nth(1).locator('input').nth(0).fill('Spring');
  await waypoints.nth(1).locator('input').nth(1).fill('3.5');
  await waypoints.nth(1).getByRole('switch').click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Route saved')).toBeVisible();

  const list = await (
    await request.get(`${API_URL}/route`, { headers })
  ).json();
  expect(list).toHaveLength(1);
  const watch = await (
    await request.get(`${API_URL}/route/${list[0].routeId}/watch`, { headers })
  ).json();
  expect(
    watch.waypoints.map(({ name, lap }: { name: string; lap: boolean }) => [
      name,
      lap,
    ]),
  ).toEqual([
    ['Summit', true],
    ['Spring', false],
  ]);
  expect(watch.track.ascent.at(-1)).toBeGreaterThan(185);
  await context.close();
});
