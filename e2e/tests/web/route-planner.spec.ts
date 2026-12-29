import { type Page, expect, test } from '@playwright/test';

import { apiHeaders, createAthlete } from '../../support/api';
import { signIn } from '../../support/browser';
import { API_URL } from '../../support/env';

// Its own athlete, not the one the other tests share. The ways come from the
// fake-brouter service: straight lines, 100 m up for each 0.01° north.
test.use({ storageState: { cookies: [], origins: [] } });

/** Opens the planner above a place, without asking the tile servers */
async function openPlanner(page: Page, center: [number, number]) {
  await page.route(/tile\.(opentopomap|openstreetmap)\.org/, (route) =>
    route.abort(),
  );
  await page.addInitScript(
    (view) => {
      localStorage.setItem('openathlete-route-planner-view', view);
    },
    JSON.stringify({ center, zoom: 14 }),
  );
  await page.goto('/dashboard/settings?tab=routes');
  await page.getByRole('link', { name: 'Draw a route' }).click();
  await expect(page.locator('.leaflet-container')).toBeVisible();
}

/** Taps the map so many pixels from its middle */
async function tap(page: Page, x: number, y: number) {
  const map = page.locator('.leaflet-container');
  const box = (await map.boundingBox())!;
  await map.click({
    position: { x: box.width / 2 + x, y: box.height / 2 + y },
  });
}

test('a route is drawn, saved with a waypoint and drawn anew', async ({
  page,
  request,
}) => {
  const athlete = await createAthlete(request);
  const headers = apiHeaders(undefined, athlete.accessToken);
  await signIn(page, athlete);
  await openPlanner(page, [46.02, 11]);

  const save = page.getByRole('button', { name: 'Save route' });
  await expect(save).toBeDisabled();
  const points = page.locator('[data-route-plan-point]');
  await tap(page, -60, 100);
  await tap(page, -60, 0);
  await tap(page, -60, -100);
  await expect(points).toHaveCount(3);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(points).toHaveCount(2);
  await tap(page, -60, -100);
  await expect(points).toHaveCount(3);

  // The point in the middle becomes a waypoint without a lap
  await page.getByTitle('Planning point 2').click();
  await page.getByRole('button', { name: 'Make it a waypoint' }).click();
  await expect(points.nth(1)).toContainText('Waypoint 1');
  await points.nth(1).getByRole('textbox').fill('Hut');
  await points.nth(1).getByRole('switch', { name: 'New lap here' }).click();
  await page.locator('#route-plan-name').fill('Over the ridge');
  await save.click();
  await expect(page.getByText('Route saved')).toBeVisible();
  // Back in the list, with the route open
  await expect(page.locator('#route-name')).toHaveValue('Over the ridge');

  const saved = async () => {
    const list = await (
      await request.get(`${API_URL}/route`, { headers })
    ).json();
    expect(list).toHaveLength(1);
    return list[0];
  };
  const first = await saved();
  expect(first.waypoints).toMatchObject([{ name: 'Hut', lap: false }]);
  expect(first.climb).toBeGreaterThan(50);

  await page.getByRole('link', { name: 'Change the line' }).click();
  await expect(points).toHaveCount(3);
  await expect(points.nth(1)).toContainText('Hut');
  await page.getByRole('button', { name: 'Same way back' }).click();
  await expect(points).toHaveCount(5);
  await save.click();
  await expect(page.getByText('Route saved').first()).toBeVisible();
  await expect(page.locator('#route-name')).toHaveValue('Over the ridge');
  const second = await saved();
  expect(second.routeId).toBe(first.routeId);
  expect(second.distance / first.distance).toBeCloseTo(2, 1);
  expect(second.waypoints).toMatchObject([{ name: 'Hut', lap: false }]);

  // Back to a planning point: the line stays, the watch has no waypoint
  await page.getByRole('link', { name: 'Change the line' }).click();
  await page.getByTitle('Hut').click();
  await page.getByRole('button', { name: 'Make it a planning point' }).click();
  await save.click();
  await expect(page.locator('#route-name')).toHaveValue('Over the ridge');
  await expect.poll(async () => (await saved()).waypoints).toEqual([]);
  expect((await saved()).distance).toBeCloseTo(second.distance, 0);
});

test('the planner says where it has no path data', async ({
  page,
  request,
}) => {
  await signIn(page, await createAthlete(request));
  await openPlanner(page, [44, 11]);
  await tap(page, -60, 60);
  await tap(page, -60, -60);
  await expect(page.getByRole('alert')).toContainText(
    'The server has no path data for this area',
  );
  await expect(page.getByRole('button', { name: 'Save route' })).toBeDisabled();
});
