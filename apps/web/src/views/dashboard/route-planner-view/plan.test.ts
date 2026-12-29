import { afterEach, describe, expect, it, vi } from 'vitest';

import { RouteDto, savePlannedRouteDtoSchema } from '@openathlete/shared';

import {
  Plan,
  closeLoop,
  joinLegs,
  outAndBack,
  planLegs,
  planOfRoute,
  planPoint,
  planToSave,
  readDraft,
  splitLeg,
  waypointNumbers,
  withoutPoint,
} from './plan';

const A = planPoint([47, 11]);
const B = planPoint([47.01, 11], { waypoint: true, name: 'Hut' });
const C = planPoint([47.02, 11], {
  straight: true,
  waypoint: true,
  name: 'Summit',
});
const waypointName = (number: number) => `Waypoint ${number}`;
const plan: Plan = { name: 'Test', profile: 'HIKING', points: [A, B, C] };
const legs = [
  {
    line: [
      [47, 11, 700],
      [47.005, 11.001, 750],
      [47.01, 11, 800],
    ],
  },
  {
    line: [
      [47.01, 11, null],
      [47.02, 11, 1000],
    ],
  },
] as Parameters<typeof joinLegs>[0];

afterEach(() => vi.unstubAllGlobals());

describe('the points of a plan', () => {
  it('asks for one way less than there are points', () => {
    expect(planLegs(plan)).toEqual([
      { profile: 'HIKING', from: [47, 11], to: [47.01, 11], straight: false },
      { profile: 'HIKING', from: [47.01, 11], to: [47.02, 11], straight: true },
    ]);
  });

  it('goes back on the same ways, straight where it came straight', () => {
    const there = outAndBack(plan.points)!;
    expect(there.map(({ latlng }) => latlng[0])).toEqual([
      47, 47.01, 47.02, 47.01, 47,
    ]);
    expect(there.map(({ straight }) => straight)).toEqual([
      false,
      false,
      true,
      true,
      false,
    ]);
    // The way back passes the hut without a second waypoint of its name
    expect(there.filter(({ waypoint }) => waypoint)).toHaveLength(2);
    expect(new Set(there.map(({ id }) => id)).size).toBe(5);
  });

  it('closes a loop, and never sets more points than a plan takes', () => {
    expect(closeLoop(plan.points)!.at(-1)!.latlng).toEqual([47, 11]);
    const many = Array.from({ length: 60 }, () => planPoint([47, 11]));
    expect(outAndBack(many)).toBeNull();
    expect(closeLoop([...many, ...many.slice(0, 40)])).toBeNull();
    expect(closeLoop([A])).toBeNull();
  });

  it('puts a point on a leg, and takes one away', () => {
    const split = splitLeg(plan.points, 1, [47.015, 11]);
    expect(split.map(({ straight }) => straight)).toEqual([
      false,
      false,
      true,
      true,
    ]);
    expect(withoutPoint(plan.points, B.id)).toEqual([A, C]);
  });
});

describe('saving a plan and going on with it', () => {
  it('joins the legs and marks where the points lie', () => {
    const joined = joinLegs(legs);
    expect(joined.indexes).toEqual([0, 2, 3]);
    expect(joined.line).toHaveLength(4);
    // The altitude the path knows, not the gap of the straight leg
    expect(joined.line[2]).toEqual([47.01, 11, 800]);
  });

  it('saves the waypoints between start and end', () => {
    const body = planToSave(plan, 'Test', joinLegs(legs), waypointName);
    expect(savePlannedRouteDtoSchema.parse(body)).toEqual(body);
    expect(body.points.map(({ waypoint }) => waypoint)).toEqual([
      null,
      { name: 'Hut', lap: true },
      null,
    ]);
  });

  it('keeps planning points out, and numbers waypoints without a name', () => {
    const points = [
      A,
      planPoint([47.002, 11], { waypoint: true }),
      // A name left from when it was a waypoint makes it none
      planPoint([47.005, 11], { name: 'Bend' }),
      planPoint([47.01, 11], { waypoint: true, name: ' ', lap: false }),
      C,
    ];
    expect(waypointNumbers(points)).toEqual([null, 1, null, 2, null]);
    const body = planToSave(
      { ...plan, points },
      'Test',
      { line: joinLegs(legs).line, indexes: [0, 1, 1, 2, 3] },
      waypointName,
    );
    expect(body.points.map(({ waypoint }) => waypoint)).toEqual([
      null,
      { name: 'Waypoint 1', lap: true },
      null,
      { name: 'Waypoint 2', lap: false },
      null,
    ]);
  });

  const route = {
    name: 'Saved',
    waypoints: [
      { name: 'Hut', distance: 1110.2, lap: false },
      { name: 'Spring', distance: 1500, lap: true },
    ],
    plan: {
      profile: 'MTB',
      points: [
        { latlng: [47, 11], straight: false, distance: 0 },
        { latlng: [47.01, 11], straight: false, distance: 1110 },
        { latlng: [47.02, 11], straight: true, distance: 2220 },
      ],
    },
    profile: {
      distance: [0, 1000, 1500, 2220],
      altitude: [700, 790, 850, 1000],
      latlng: [
        [47, 11],
        [47.009, 11],
        [47.0135, 11],
        [47.02, 11],
      ],
    },
  } as unknown as RouteDto;

  it('gives the points of a saved route their waypoints back', () => {
    const again = planOfRoute(route, waypointName)!;
    expect(again).toMatchObject({ name: 'Saved', profile: 'MTB' });
    expect(
      again.points.map(({ waypoint, name, lap, straight, latlng }) => [
        waypoint,
        name,
        lap,
        straight,
        latlng[0],
      ]),
    ).toEqual([
      [false, '', true, false, 47],
      [true, 'Hut', false, false, 47.01],
      // Added by its distance: now a point on the line
      [true, 'Spring', true, true, 47.0135],
      [false, '', true, true, 47.02],
    ]);
  });

  it('lets a waypoint called by its number take another one', () => {
    const again = planOfRoute(
      {
        ...route,
        waypoints: [{ name: 'Waypoint 1', distance: 1110, lap: true }],
      },
      waypointName,
    )!;
    expect(again.points[1]).toMatchObject({ waypoint: true, name: '' });
  });

  it('has no points for an imported route', () => {
    expect(planOfRoute({ ...route, plan: null }, waypointName)).toBeNull();
  });

  it('reads a draft from before waypoints were a kind of their own', () => {
    const { waypoint: _a, ...start } = A;
    const { waypoint: _b, ...hut } = B;
    const draft = { key: 'new', plan: { ...plan, points: [start, hut] } };
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(draft) });
    expect(readDraft('new')!.points.map(({ waypoint }) => waypoint)).toEqual([
      false,
      true,
    ]);
    expect(readDraft('7:now')).toBeNull();
  });
});
