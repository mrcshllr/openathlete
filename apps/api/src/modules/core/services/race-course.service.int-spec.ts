import { BadRequestException, NotFoundException } from '@nestjs/common';

import { CaslAbilityFactory } from 'src/modules/auth';
import { AuthUser } from 'src/modules/auth/decorators/user.decorator';
import {
  DELETED_ATHLETE_ID,
  DELETED_USER_ID,
  accountFixtureSql,
} from 'src/modules/auth/services/account-deletion.fixture';
import { PrismaService } from 'src/modules/prisma/services/prisma.service';

import { compressActivityStream } from '../helpers/activity-stream';
import { RaceCourseService } from './race-course.service';

const databaseUrl = process.env.INTEGRATION_DATABASE_URL;
if (!databaseUrl)
  throw new Error(
    'INTEGRATION_DATABASE_URL must point to a disposable test database',
  );

/** 4.4 km going north: 2.2 km up at about 9 %, then down again */
const hillGpx = Buffer.from(
  `<?xml version="1.0"?><gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="46.020000" lon="11.000000"><name>Summit</name></wpt><trk><trkseg>${Array.from(
    { length: 41 },
    (_, step) =>
      `<trkpt lat="${(46 + step * 0.001).toFixed(6)}" lon="11.000000"><ele>${
        1000 + 10 * (step <= 20 ? step : 40 - step)
      }</ele></trkpt>`,
  ).join('')}</trkseg></trk></gpx>`,
);
const file = { buffer: hillGpx, size: hillGpx.length };

describe('RaceCourseService (PostgreSQL)', () => {
  let prisma: PrismaService;
  let service: RaceCourseService;
  const athlete = {
    userId: DELETED_USER_ID,
    email: 'athlete@example.com',
    athlete: { athleteId: DELETED_ATHLETE_ID },
    coachAthletes: [],
  } as unknown as AuthUser;
  const stranger = {
    userId: 999_001,
    email: 'stranger@example.com',
    athlete: null,
    coachAthletes: [],
  } as unknown as AuthUser;
  const raceDay = new Date('2026-06-20T06:00:00Z');
  let raceId: number;

  beforeAll(async () => {
    prisma = new PrismaService({ datasourceUrl: databaseUrl });
    await prisma.$connect();
    service = new RaceCourseService(prisma, new CaslAbilityFactory());
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    jest.setSystemTime(new Date('2026-06-10T12:00:00Z'));
  });

  afterAll(async () => {
    jest.useRealTimers();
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
    const race = await prisma.event.create({
      data: {
        name: 'Hill race',
        type: 'COMPETITION',
        startDate: raceDay,
        endDate: raceDay,
        athleteId: DELETED_ATHLETE_ID,
        competition: { create: { sport: 'TRAIL_RUNNING' } },
      },
    });
    raceId = race.eventId;
  });

  /** A run of the athlete with the time and vertical speed held on slopes */
  async function run(
    start: string,
    bins: [
      kind: 'GRADE' | 'DRIFT_PACE',
      bin: number,
      seconds: number,
      value: number,
    ][],
  ) {
    const startDate = new Date(start);
    const event = await prisma.event.create({
      data: {
        name: start,
        type: 'ACTIVITY',
        startDate,
        endDate: new Date(startDate.getTime() + 3600_000),
        athleteId: DELETED_ATHLETE_ID,
        activity: {
          create: {
            sport: 'TRAIL_RUNNING',
            distance: 10000,
            elevationGain: 100,
            movingTime: 3000,
            averageSpeed: 3,
            maxSpeed: 5,
            externalId: start,
          },
        },
      },
      include: { activity: true },
    });
    await prisma.activityProfileBin.createMany({
      data: bins.map(([kind, bin, seconds, value]) => ({
        eventActivityId: event.activity!.eventActivityId,
        kind,
        bin,
        seconds,
        value,
      })),
    });
  }

  it('has no course until a file is given', async () => {
    expect(await service.get(athlete, raceId)).toBeNull();
  });

  it('keeps the course of a file, with the waypoints it names', async () => {
    const course = await service.upload(athlete, raceId, file);

    expect(course.distance).toBeGreaterThan(4400);
    expect(course.climb).toBeGreaterThan(185);
    expect(course.waypoints.map(({ name }) => name)).toEqual(['Summit']);
    expect(course.profile.distance.length).toBe(course.profile.altitude.length);
    // No run of the athlete and no target: nothing to reckon from
    expect(course).toMatchObject({ plan: null, ownSlopes: 0, ownFade: null });
    expect(await service.get(athlete, raceId)).toEqual(course);
  });

  it('plans to a target time on the shape of the model, without a run', async () => {
    await service.upload(athlete, raceId, file);
    const { plan } = await service.update(athlete, raceId, {
      targetSeconds: 3600,
      waypoints: [
        {
          name: 'Summit',
          distance: 2224,
          stopSeconds: 120,
          cutoffSeconds: 3000,
        },
      ],
    });

    expect(plan).toMatchObject({ basis: 'target', totalSeconds: 3600 });
    const [summit, finish] = plan!.legs;
    // The climb takes most of the time
    expect(summit.arrival).toBeGreaterThan(2000);
    expect(summit.departure).toBe(summit.arrival + 120);
    expect(summit.cutoffMargin).toBe(3000 - summit.departure);
    expect(finish.arrival).toBe(3600);
    expect(summit.carbs).toBeNull();

    // 60 g an hour of motion, shared out by the time of each leg
    const fueled = await service.update(athlete, raceId, { carbsPerHour: 60 });
    const carbs = fueled.plan!.legs.map((leg) => leg.carbs!);
    expect(carbs[0]).toBe(Math.round(summit.movingSeconds / 60));
    expect(carbs[0] + carbs[1]).toBeGreaterThanOrEqual(57);
    expect(carbs[0] + carbs[1]).toBeLessThanOrEqual(59);
  });

  it('estimates from the speeds the athlete held on each slope', async () => {
    await service.upload(athlete, raceId, file);
    // 600 m/h up 9 %: 1.85 m/s over the ground. 1080 m/h down 9 %: 3.33 m/s
    await run('2026-05-20T08:00:00Z', [
      ['GRADE', 9, 1200, 600],
      ['GRADE', -9, 1200, 1080],
      // In passing: too short for a speed of their own
      ['GRADE', 20, 60, 900],
    ]);
    // Before the twelve weeks, and after the race: neither counts
    await run('2026-01-10T08:00:00Z', [['GRADE', 9, 5000, 300]]);

    const course = await service.get(athlete, raceId);

    expect(course!.ownSlopes).toBe(2);
    expect(course!.plan!.basis).toBe('estimate');
    // About 2224 m at 1.85 m/s and as much at 3.33 m/s
    expect(course!.plan!.movingSeconds).toBeGreaterThan(1750);
    expect(course!.plan!.movingSeconds).toBeLessThan(2000);
  });

  it('adds the heat of the race to an estimate, and its height beyond that of training', async () => {
    await service.upload(athlete, raceId, file);
    await run('2026-05-20T08:00:00Z', [
      ['GRADE', 9, 1200, 600],
      ['GRADE', -9, 1200, 1080],
    ]);
    const plain = await service.get(athlete, raceId);
    // Nothing given, no outing normalised: nothing is reckoned
    expect(plain).toMatchObject({ temperature: null, conditionSeconds: null });

    // 32 °C at the start: 10 % slower, a little less higher up
    const hot = await service.update(athlete, raceId, { temperature: 32 });
    const added = hot.conditionSeconds!;
    expect(added / plain!.plan!.movingSeconds).toBeGreaterThan(0.08);
    expect(added / plain!.plan!.movingSeconds).toBeLessThan(0.11);
    expect(hot.plan!.movingSeconds).toBe(plain!.plan!.movingSeconds + added);

    // Training lost a tenth of its time to its own heat: the race adds less
    const trained = await prisma.eventActivity.findFirstOrThrow({
      where: { externalId: '2026-05-20T08:00:00Z' },
    });
    await prisma.eventActivityNormalization.create({
      data: {
        eventActivityId: trained.eventActivityId,
        factors: {
          create: [
            { factor: 'TEMPERATURE', timeSeconds: 300, percent: 0.1 },
            { factor: 'ALTITUDE', timeSeconds: 0, percent: 0 },
          ],
        },
      },
    });
    const used = await service.get(athlete, raceId);
    expect(used!.conditionSeconds!).toBeLessThan(added / 2);

    // A target time is only spread
    const target = await service.update(athlete, raceId, {
      targetSeconds: 3600,
    });
    expect(target.conditionSeconds).toBeNull();
    expect(target.plan!.totalSeconds).toBe(3600);
  });

  it('fades by what the long outings of the athlete show', async () => {
    await service.upload(athlete, raceId, file);
    for (const [day, drift] of [
      ['2026-04-01', 8],
      ['2026-04-08', 12],
      ['2026-04-15', 20],
    ] as const) {
      await run(`${day}T08:00:00Z`, [['DRIFT_PACE', 0, 3 * 3600, drift]]);
    }
    // An hour and a half: too short to tell of a race
    await run('2026-04-20T08:00:00Z', [['DRIFT_PACE', 0, 5400, 40]]);

    // The middle drift of 12 % between thirds: 9 % between halves
    expect((await service.get(athlete, raceId))!.ownFade).toBeCloseTo(0.09, 5);
    // Set for this race, it takes over
    expect((await service.update(athlete, raceId, { fade: 0.2 })).fade).toBe(
      0.2,
    );
  });

  it('refuses a waypoint beyond the finish, and a file that is no course', async () => {
    await service.upload(athlete, raceId, file);
    await expect(
      service.update(athlete, raceId, {
        waypoints: [
          { name: 'Far', distance: 9000, stopSeconds: 0, cutoffSeconds: null },
        ],
      }),
    ).rejects.toEqual(new BadRequestException('WAYPOINT_OFF_COURSE'));
    const junk = Buffer.from('nothing');
    await expect(
      service.upload(athlete, raceId, { buffer: junk, size: junk.length }),
    ).rejects.toEqual(new BadRequestException('GPX_INVALID'));
  });

  it('looks back on the race from the activity linked to it', async () => {
    expect(await service.review(athlete, raceId)).toBeNull();
    // An hour at 1 Hz: 3 m/s for 40 minutes, then 2.4 m/s
    const time = Array.from({ length: 3601 }, (_, second) => second);
    let metres = 0;
    const distance = time.map((second) => {
      if (second > 0) metres += second <= 2400 ? 3 : 2.4;
      return Math.round(metres * 10) / 10;
    });
    const startDate = new Date('2026-06-05T06:00:00Z');
    const done = await prisma.event.create({
      data: {
        name: 'Raced',
        type: 'ACTIVITY',
        startDate,
        endDate: new Date(startDate.getTime() + 3600_000),
        athleteId: DELETED_ATHLETE_ID,
        activity: {
          create: {
            sport: 'TRAIL_RUNNING',
            distance: metres,
            elevationGain: 0,
            movingTime: 3600,
            averageSpeed: 2.8,
            maxSpeed: 3,
            externalId: 'raced',
            stream: compressActivityStream({ time, distance }) as object,
          },
        },
      },
      include: { activity: true },
    });
    await prisma.eventCompetition.update({
      where: { eventId: raceId },
      data: { relatedActivityId: done.activity!.eventActivityId },
    });

    const review = await service.review(athlete, raceId);

    expect(review!.thirds[0].speed).toBeCloseTo(3, 1);
    expect(review!.thirds[2].speed).toBeCloseTo(2.4, 1);
    expect(review!.fade).toBeCloseTo(-20, 0);
    // No course, hence no plan to set it against
    expect(review!.legs).toBeNull();
    await expect(service.review(stranger, raceId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('gives the course back as a file, the plan in its waypoints', async () => {
    await service.upload(athlete, raceId, file);
    await service.update(athlete, raceId, { targetSeconds: 3600 });

    const { fileName, content } = await service.gpx(athlete, raceId);

    expect(fileName).toBe('Hill-race.gpx');
    expect(content).toContain('<trkseg>');
    // The summit comes after most of the hour, on a target of 1:00
    expect(content).toMatch(/<name>Summit 0:[3-5]\d<\/name>/);
    await expect(service.gpx(stranger, raceId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('sends the course to the Suunto account of the athlete', async () => {
    const importRoute = jest.fn().mockResolvedValue(undefined);
    const sending = new RaceCourseService(prisma, new CaslAbilityFactory(), {
      importRoute,
    });
    await sending.upload(athlete, raceId, file);
    await sending.update(athlete, raceId, { targetSeconds: 3600 });

    // No account connected: nowhere to send, and the course says so
    expect((await sending.get(athlete, raceId))!.sendTo).toEqual([]);
    await expect(sending.sendToSuunto(athlete, raceId)).rejects.toMatchObject({
      message: 'NO_SUUNTO_ACCOUNT',
    });

    const account = await prisma.providerAccount.create({
      data: {
        provider: 'SUUNTO',
        accessToken: 'token',
        athleteId: DELETED_ATHLETE_ID,
      },
    });
    expect((await sending.get(athlete, raceId))!.sendTo).toEqual(['suunto']);
    await sending.sendToSuunto(athlete, raceId);
    expect(importRoute).toHaveBeenCalledTimes(1);
    const [to, gpx] = importRoute.mock.calls[0];
    expect(to.providerAccountId).toBe(account.providerAccountId);
    // The file of the download: Suunto reads the type as an aid station
    expect(gpx).toMatch(
      /<name>Summit 0:[3-5]\d<\/name><type>Aid_station<\/type>/,
    );

    importRoute.mockRejectedValueOnce(new Error('404'));
    await expect(sending.sendToSuunto(athlete, raceId)).rejects.toMatchObject({
      message: 'SUUNTO_REFUSED',
    });
    await expect(sending.sendToSuunto(stranger, raceId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('goes with its race', async () => {
    await service.upload(athlete, raceId, file);
    await service.remove(athlete, raceId);
    expect(await service.get(athlete, raceId)).toBeNull();

    await service.upload(athlete, raceId, file);
    await prisma.eventCompetition.delete({ where: { eventId: raceId } });
    expect(await prisma.raceCourse.count()).toBe(0);
  });

  it('is out of reach of someone who cannot read the race', async () => {
    await service.upload(athlete, raceId, file);
    await expect(service.get(stranger, raceId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      service.update(stranger, raceId, { targetSeconds: 3600 }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
