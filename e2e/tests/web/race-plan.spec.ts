import { expect, test } from '@playwright/test';

import { apiHeaders, createAthlete } from '../../support/api';
import { API_URL } from '../../support/env';

/** 4.4 km going north: 2.2 km up at about 9 %, then down again */
const hillGpx = `<?xml version="1.0"?><gpx version="1.1" creator="e2e" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="46.020000" lon="11.000000"><name>Summit</name></wpt><trk><trkseg>${Array.from(
  { length: 41 },
  (_, step) =>
    `<trkpt lat="${(46 + step * 0.001).toFixed(6)}" lon="11.000000"><ele>${
      1000 + 10 * (step <= 20 ? step : 40 - step)
    }</ele></trkpt>`,
).join('')}</trkseg></trk></gpx>`;

test('a race takes a GPX course and plans it to a target time', async ({
  request,
}) => {
  const athlete = await createAthlete(request);
  const headers = apiHeaders(undefined, athlete.accessToken);
  const start = new Date(Date.now() + 30 * 86_400_000);
  const created = await request.post(`${API_URL}/event`, {
    headers,
    data: {
      type: 'COMPETITION',
      name: 'Hill race',
      sport: 'TRAIL_RUNNING',
      description: '',
      startDate: start.toISOString(),
      endDate: new Date(start.getTime() + 3600_000).toISOString(),
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const { eventId } = await created.json();
  const url = `${API_URL}/event/${eventId}/course`;

  // No course yet: an empty answer, not an error
  const none = await request.get(url, { headers });
  expect(none.status()).toBe(200);
  expect(await none.text()).toBe('');

  // The file goes through the same proxy as the app's uploads
  const uploaded = await request.put(url, {
    headers,
    multipart: {
      file: {
        name: 'hill.gpx',
        mimeType: 'application/gpx+xml',
        buffer: Buffer.from(hillGpx),
      },
    },
  });
  expect(uploaded.status(), await uploaded.text()).toBe(200);
  const course = await uploaded.json();
  expect(course.distance).toBeGreaterThan(4400);
  expect(course.climb).toBeGreaterThan(185);
  expect(course.waypoints.map(({ name }: { name: string }) => name)).toEqual([
    'Summit',
  ]);
  // A new athlete has no run to estimate from
  expect(course.plan).toBeNull();

  const planned = await request.patch(url, {
    headers,
    data: {
      targetSeconds: 3600,
      waypoints: [
        {
          name: 'Summit',
          distance: 2224,
          stopSeconds: 120,
          cutoffSeconds: 3000,
        },
      ],
    },
  });
  expect(planned.status(), await planned.text()).toBe(200);
  const { plan } = await planned.json();
  expect(plan.basis).toBe('target');
  expect(plan.totalSeconds).toBe(3600);
  expect(plan.legs).toHaveLength(2);
  expect(plan.legs[0].cutoffMargin).toBe(3000 - plan.legs[0].departure);

  // The course lies where the file put it, for the map
  expect(course.profile.latlng).toHaveLength(course.profile.distance.length);
  // No watch account on a new athlete: nowhere to send the course
  expect(course.sendTo).toEqual([]);
  const sent = await request.post(`${url}/send`, { headers });
  expect(sent.status()).toBe(409);

  // Heat and a fade of one's own are kept; a target time is only spread
  const hot = await request.patch(url, {
    headers,
    data: { temperature: 28, fade: 0.1 },
  });
  expect(hot.status(), await hot.text()).toBe(200);
  expect(await hot.json()).toMatchObject({
    temperature: 28,
    fade: 0.1,
    conditionSeconds: null,
    plan: { totalSeconds: 3600 },
  });

  // Another athlete has no way to it
  const other = await createAthlete(request);
  const refused = await request.get(url, {
    headers: apiHeaders(undefined, other.accessToken),
  });
  expect(refused.status()).toBe(404);

  expect((await request.delete(url, { headers })).status()).toBe(204);
  expect(await (await request.get(url, { headers })).text()).toBe('');
});
