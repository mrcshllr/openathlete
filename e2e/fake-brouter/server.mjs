// A stand-in for BRouter in the end-to-end tests: the API reaches it through
// BROUTER_URL. Every way is a straight line of ten steps, climbing 100 m for
// each 0.01° of latitude above 46°, so tests can assert exact values. South
// of 45° it has no path data, as BRouter without the segment.
import { createServer } from 'node:http';

const STEPS = 10;

function send(response, status, body) {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(typeof body === 'string' ? body : JSON.stringify(body));
}

const altitude = (latitude) => 1000 + (latitude - 46) * 10_000;

createServer((request, response) => {
  const url = new URL(request.url, 'http://fake-brouter');

  if (url.pathname === '/health') return send(response, 200, { ok: true });
  if (url.pathname !== '/brouter') return send(response, 404, 'not found');

  const places = (url.searchParams.get('lonlats') ?? '')
    .split('|')
    .map((place) => place.split(',').map(Number));
  if (places.length !== 2 || places.flat().some(Number.isNaN))
    return send(response, 400, 'wrong lonlats');
  const [from, to] = places;
  if (from[1] < 45 || to[1] < 45)
    return send(response, 400, 'datafile E10_N40.rd5 not found\n');

  const same = from[0] === to[0] && from[1] === to[1];
  const coordinates = Array.from({ length: same ? 1 : STEPS + 1 }, (_, i) => {
    const longitude = from[0] + ((to[0] - from[0]) * i) / STEPS;
    const latitude = from[1] + ((to[1] - from[1]) * i) / STEPS;
    return [longitude, latitude, altitude(latitude)];
  });
  send(response, 200, {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates },
      },
    ],
  });
}).listen(Number(process.env.PORT ?? 8080));
