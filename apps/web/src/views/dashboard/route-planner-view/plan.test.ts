import { describe, expect, it } from 'vitest';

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
  splitLeg,
  withoutPoint,
} from './plan';

const A = planPoint([47, 11]);
const B = planPoint([47.01, 11], { name: 'Hut' });
const C = planPoint([47.02, 11], { straight: true, name: 'Summit' });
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
    expect(there.filter(({ name }) => name)).toHaveLength(2);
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

  it('saves the points between start and end with their names', () => {
    const body = planToSave(plan, 'Test', joinLegs(legs));
    expect(savePlannedRouteDtoSchema.parse(body)).toEqual(body);
    expect(body.points.map(({ waypoint }) => waypoint)).toEqual([
      null,
      { name: 'Hut', lap: true },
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
    const again = planOfRoute(route)!;
    expect(again).toMatchObject({ name: 'Saved', profile: 'MTB' });
    expect(
      again.points.map(({ name, lap, straight, latlng }) => [
        name,
        lap,
        straight,
        latlng[0],
      ]),
    ).toEqual([
      ['', true, false, 47],
      ['Hut', false, false, 47.01],
      // Added by its distance: now a point on the line
      ['Spring', true, true, 47.0135],
      ['', true, true, 47.02],
    ]);
  });

  it('has no points for an imported route', () => {
    expect(planOfRoute({ ...route, plan: null })).toBeNull();
  });
});
