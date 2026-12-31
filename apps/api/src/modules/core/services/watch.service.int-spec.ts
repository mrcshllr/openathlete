import { ForbiddenException, NotFoundException } from '@nestjs/common';

import { defaultWatchSportSettings } from '@openathlete/shared';

import { AuthUser } from 'src/modules/auth/decorators/user.decorator';
import {
  COACH_ATHLETE_ID,
  DELETED_ATHLETE_ID,
  DELETED_USER_ID,
  accountFixtureSql,
} from 'src/modules/auth/services/account-deletion.fixture';
import { PrismaService } from 'src/modules/prisma/services/prisma.service';

import { WatchService } from './watch.service';

const databaseUrl = process.env.INTEGRATION_DATABASE_URL;
if (!databaseUrl)
  throw new Error(
    'INTEGRATION_DATABASE_URL must point to a disposable test database',
  );

// The fixture's heart rate zone Z1 (100-130 bpm) of athlete 2001
const ZONE_ID = 2201;

describe('watch sessions (PostgreSQL)', () => {
  let prisma: PrismaService;
  let service: WatchService;
  const athlete = {
    userId: DELETED_USER_ID,
    email: 'athlete@example.com',
    athlete: { athleteId: DELETED_ATHLETE_ID },
    coachAthletes: [],
  } as unknown as AuthUser;
  const coachOnly = {
    userId: 999_001,
    email: 'coach@example.com',
    athlete: null,
    coachAthletes: [],
  } as unknown as AuthUser;

  /** 10 min easy, then 3 × (3 min in Z1, 1 min open) */
  const plan = (eventId: number, day: string) =>
    prisma.event.create({
      data: {
        eventId,
        name: `Session ${eventId}`,
        type: 'TRAINING',
        startDate: new Date(`${day}T00:00:00Z`),
        endDate: new Date(`${day}T00:00:00Z`),
        athleteId: DELETED_ATHLETE_ID,
        training: {
          create: {
            sport: 'RUNNING',
            goalDuration: 1320,
            workout: {
              create: {
                steps: {
                  create: [
                    {
                      orderIndex: 0,
                      stepType: 'WARMUP',
                      durationType: 'TIME',
                      durationValue: 600,
                    },
                    {
                      orderIndex: 1,
                      stepType: 'REPEAT',
                      durationType: 'OPEN',
                      repeatBlock: {
                        create: {
                          repetitions: 3,
                          childSteps: {
                            create: [
                              {
                                orderIndex: 0,
                                stepType: 'INTERVAL_ACTIVE',
                                durationType: 'TIME',
                                durationValue: 180,
                                targets: {
                                  create: {
                                    targetType: 'ZONE',
                                    targetValue: ZONE_ID,
                                  },
                                },
                              },
                              {
                                orderIndex: 1,
                                stepType: 'INTERVAL_REST',
                                durationType: 'TIME',
                                durationValue: 60,
                              },
                            ],
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
        },
      },
    });

  beforeAll(async () => {
    prisma = new PrismaService({ datasourceUrl: databaseUrl });
    await prisma.$connect();
    service = new WatchService(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    const tables = await prisma.$queryRaw<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations'`;
    await prisma.$executeRawUnsafe(
      `TRUNCATE ${tables.map((t) => `"${t.table_name}"`).join(', ')} RESTART IDENTITY CASCADE`,
    );
    for (const sql of accountFixtureSql) await prisma.$executeRawUnsafe(sql);
  });

  it("gives the day's session with targets a watch can follow", async () => {
    await plan(9101, '2026-03-10');
    await plan(9102, '2026-03-11');
    await prisma.athleteMetric.create({
      data: {
        type: 'HR_MAX',
        date: new Date('2026-01-01'),
        value: 190,
        athleteId: DELETED_ATHLETE_ID,
      },
    });

    const today = await service.today(athlete, '2026-03-10');

    expect(today.sessions).toHaveLength(1);
    const [session] = today.sessions;
    expect(session).toMatchObject({
      eventId: 9101,
      sport: 'RUNNING',
      goalDuration: 1320,
    });
    expect(session.steps).toHaveLength(2);
    expect(session.steps[0]).toMatchObject({
      type: 'WorkoutStep',
      durationType: 'TIME',
      durationValue: 600,
      targetType: null,
    });
    // Each step of the block once, inside it
    expect(session.steps[1]).toMatchObject({
      type: 'WorkoutRepeatStep',
      repeatValue: 3,
      steps: [
        {
          type: 'WorkoutStep',
          durationValue: 180,
          targetType: 'HEART_RATE',
          targetValueLow: 100,
          targetValueHigh: 130,
        },
        { type: 'WorkoutStep', durationValue: 60, targetType: null },
      ],
    });
    expect(today.metrics.HR_MAX).toBe(190);
    expect(today.zones.HEARTRATE).toEqual([
      { name: 'Z1', min: 100, max: 130, sports: [] },
    ]);
  });

  it('gives the week after the day too, for a watch without network', async () => {
    await plan(9100, '2026-03-09');
    await plan(9101, '2026-03-10');
    await plan(9103, '2026-03-17');
    await plan(9102, '2026-03-12');
    await plan(9104, '2026-03-18');

    const today = await service.today(athlete, '2026-03-10');

    expect(today.sessions.map((s) => [s.eventId, s.date])).toEqual([
      [9101, '2026-03-10'],
    ]);
    expect(today.upcoming.map((s) => [s.eventId, s.date])).toEqual([
      [9102, '2026-03-12'],
      [9103, '2026-03-17'],
    ]);
    // With steps to follow, as the day's own
    expect(today.upcoming[0].steps).toHaveLength(2);
  });

  it('gives the best power of each sport, without what was excluded', async () => {
    const [activity] = await prisma.$queryRaw<
      { event_activity_id: number; sport: string }[]
    >`SELECT a.event_activity_id, a.sport::text AS sport FROM event_activity a
      JOIN event e ON e.event_id = a.event_id
      WHERE e.athlete_id = ${DELETED_ATHLETE_ID} LIMIT 1`;
    await prisma.record.deleteMany();
    const record = (duration: number, value: number) => ({
      type: 'POWER' as const,
      date: new Date('2026-01-01'),
      duration,
      value,
      athleteId: DELETED_ATHLETE_ID,
      eventActivityId: activity.event_activity_id,
    });
    await prisma.record.createMany({
      data: [record(5, 700), record(5, 820), record(60, 410), record(30, 600)],
    });
    const { sport } = activity;
    expect((await service.today(athlete, '2026-03-10')).powerRecords).toEqual([
      { sport, seconds: 5, watts: 820 },
      { sport, seconds: 60, watts: 410 },
    ]);
    await prisma.recordExclusion.create({
      data: {
        eventActivityId: activity.event_activity_id,
        type: 'POWER',
        duration: 5,
      },
    });
    expect((await service.today(athlete, '2026-03-10')).powerRecords).toEqual([
      { sport, seconds: 60, watts: 410 },
    ]);
  });

  it('gives an empty day, and nothing to a user who is not an athlete', async () => {
    await plan(9101, '2026-03-10');
    expect((await service.today(athlete, '2026-03-12')).sessions).toEqual([]);
    await expect(service.today(coachOnly, '2026-03-10')).rejects.toThrow(
      ForbiddenException,
    );
  });

  describe('settings', () => {
    const running = defaultWatchSportSettings('running');
    const withField = (field: string) => ({
      ...running,
      pages: [{ fields: [field] }],
    });

    beforeEach(() => prisma.watchSportSettings.deleteMany());

    it('are empty until a sport is saved, then hold it', async () => {
      expect(await service.settings(athlete)).toEqual({ sports: [] });
      const settings = withField('someNewField');
      const saved = await service.saveSettings(athlete, 'running', {
        settings,
      });
      expect(saved).toMatchObject({ sport: 'running', settings });
      expect(await service.settings(athlete)).toEqual({ sports: [saved] });
    });

    it('keep the latest change, whichever arrives last', async () => {
      const newer = await service.saveSettings(athlete, 'running', {
        settings: withField('pace'),
        changedAt: '2026-03-10T12:00:00Z',
      });
      // A watch that was offline since the morning
      const answer = await service.saveSettings(athlete, 'running', {
        settings: withField('power'),
        changedAt: '2026-03-10T08:00:00Z',
      });
      expect(answer).toEqual(newer);

      const latest = await service.saveSettings(athlete, 'running', {
        settings: withField('clock'),
      });
      expect(latest.settings.pages[0].fields).toEqual(['clock']);
    });

    it('do not trust a watch ahead of time', async () => {
      await service.saveSettings(athlete, 'running', {
        settings: withField('pace'),
        changedAt: '2999-01-01T00:00:00Z',
      });
      await new Promise((resolve) => setTimeout(resolve, 5));
      const later = await service.saveSettings(athlete, 'running', {
        settings: withField('clock'),
      });
      expect(later.settings.pages[0].fields).toEqual(['clock']);
    });

    it('are refused to a user who is not an athlete', async () => {
      await expect(service.settings(coachOnly)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('presets', () => {
    const pages = [{ fields: ['pace', 'heartRateTrend'] }];
    const other = {
      ...athlete,
      athlete: { athleteId: COACH_ATHLETE_ID },
    } as unknown as AuthUser;

    beforeEach(() => prisma.watchPreset.deleteMany());

    it('are saved, renamed and deleted', async () => {
      const saved = await service.createPreset(athlete, {
        name: 'Race',
        pages,
      });
      expect(saved).toEqual({
        watchPresetId: saved.watchPresetId,
        name: 'Race',
        pages,
      });
      const renamed = await service.renamePreset(athlete, saved.watchPresetId, {
        name: 'Marathon',
      });
      expect(renamed).toEqual({ ...saved, name: 'Marathon' });
      expect(await service.presets(athlete)).toEqual({ presets: [renamed] });
      await service.deletePreset(athlete, saved.watchPresetId);
      expect(await service.presets(athlete)).toEqual({ presets: [] });
    });

    it("are out of another athlete's reach", async () => {
      const { watchPresetId } = await service.createPreset(athlete, {
        name: 'Race',
        pages,
      });
      expect(await service.presets(other)).toEqual({ presets: [] });
      await expect(
        service.renamePreset(other, watchPresetId, { name: 'Mine' }),
      ).rejects.toThrow(NotFoundException);
      await expect(service.deletePreset(other, watchPresetId)).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.presets(coachOnly)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });
});
