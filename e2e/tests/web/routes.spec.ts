import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { apiHeaders, createAthlete } from '../../support/api';
import { signIn } from '../../support/browser';
import { API_URL } from '../../support/env';

/** 4.4 km going north: 2.2 km up at about 9 %, then down again */
const hillGpx = `<?xml version="1.0"?><gpx version="1.1" creator="e2e" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="46.020000" lon="11.000000"><name>Summit</name></wpt><trk><name>Hill</name><trkseg>${Array.from(
  { length: 41 },
  (_, step) =>
    `<trkpt lat="${(46 + step * 0.001).toFixed(6)}" lon="11.000000"><ele>${
      1000 + 10 * (step <= 20 ? step : 40 - step)
    }</ele></trkpt>`,
).join('')}</trkseg></trk></gpx>`;

// Its own athlete, not the one the other tests share
test.use({ storageState: { cookies: [], origins: [] } });

test('a route is imported, gets a waypoint and reaches the watch', async ({
  page,
  request,
}) => {
  const athlete = await createAthlete(request);
  const headers = apiHeaders(undefined, athlete.accessToken);
  await signIn(page, athlete);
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
});

test('the track of an activity becomes a route', async ({ page, request }) => {
  const athlete = await createAthlete(request);
  const imported = await request.post(`${API_URL}/activity-import/gpx`, {
    headers: apiHeaders(undefined, athlete.accessToken),
    multipart: {
      file: {
        name: 'run.gpx',
        mimeType: 'application/octet-stream',
        buffer: readFileSync(
          path.join(import.meta.dirname, '../../fixtures/synthetic-run.gpx'),
        ),
      },
      name: 'Morning run',
      sport: 'RUNNING',
    },
  });
  expect(imported.status(), await imported.text()).toBe(201);
  const { eventId } = (await imported.json()) as { eventId: number };
  await signIn(page, athlete);
  await page.goto(`/dashboard/activity/${eventId}`);
  await page.getByRole('button', { name: 'Save as route' }).click();
  await expect(page.locator('#route-name')).toHaveValue('Morning run');
});
