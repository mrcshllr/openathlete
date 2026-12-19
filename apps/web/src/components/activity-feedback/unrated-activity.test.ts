import { describe, expect, it } from 'vitest';

import { EVENT_TYPE, Event } from '@openathlete/shared';

import { findUnratedActivity } from './unrated-activity';

const now = new Date('2026-12-19T12:00:00Z');
const activity = (overrides: Record<string, unknown> = {}) =>
  ({
    eventId: 1,
    type: EVENT_TYPE.ACTIVITY,
    athleteId: 7,
    endDate: new Date('2026-12-19T09:00:00Z'),
    feedbackQuestions: [{ answerText: null }],
    ...overrides,
  }) as unknown as Event;

describe('findUnratedActivity', () => {
  it("finds the last day's activity with every question open", () => {
    expect(findUnratedActivity([activity()], 7, now)?.eventId).toBe(1);
  });

  it('leaves out what is answered, skipped, older, put aside or not theirs', () => {
    expect(
      findUnratedActivity(
        [activity({ feedbackQuestions: [{ answerText: 'good' }] })],
        7,
        now,
      ),
    ).toBeUndefined();
    expect(
      findUnratedActivity([activity({ feedbackSkipped: true })], 7, now),
    ).toBeUndefined();
    expect(
      findUnratedActivity(
        [activity({ endDate: new Date('2026-12-18T09:00:00Z') })],
        7,
        now,
      ),
    ).toBeUndefined();
    expect(
      findUnratedActivity([activity()], 7, now, new Set([1])),
    ).toBeUndefined();
    expect(findUnratedActivity([activity()], 8, now)).toBeUndefined();
    expect(
      findUnratedActivity([activity({ feedbackQuestions: [] })], 7, now),
    ).toBeUndefined();
  });
});
