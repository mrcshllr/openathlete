import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  PayloadTooLargeException,
} from '@nestjs/common';

import { Prisma } from '@openathlete/database';
import {
  CompressedActivityStream,
  GradeSpeed,
  MAX_PLAN_FADE,
  RaceCourseDto,
  RaceReviewDto,
  RaceWaypointDto,
  TrainingConditions,
  UpdateRaceCourseDto,
  planRace,
  raceConditions,
  raceReview,
  raceWaypointSchema,
  speedOnSlope,
} from '@openathlete/shared';

import { CaslAbilityFactory } from 'src/modules/auth';
import { AuthUser } from 'src/modules/auth/decorators/user.decorator';
import { accessibleBy } from 'src/modules/auth/services/casl-prisma';
import { PrismaService } from 'src/modules/prisma/services/prisma.service';
import type { SuuntoProviderService } from 'src/modules/providers-sync/providers/suunto.provider.service';

import { uncompressActivityStream } from '../helpers/activity-stream';
import {
  StoredCourseProfile,
  courseFromGpx,
  courseToGpx,
} from '../helpers/race-course';

export type CourseFile = { buffer: Buffer; size: number };

/**
 * What imports a course as a route at Suunto. Behind a token, so that this
 * service does not load the provider, and with it the parsers of activity
 * files, wherever it is used.
 */
export const COURSE_ROUTE_SENDER = Symbol('COURSE_ROUTE_SENDER');
export type CourseRouteSender = Pick<SuuntoProviderService, 'importRoute'>;

/** A GPX course is text: 20 MB holds any race */
export const MAX_COURSE_BYTES = 20 * 1024 * 1024;
/** The athlete's speeds come from the outings of these days before the race */
const SPEED_DAYS = 84;
/** A slope needs this much time for the athlete's own speed to be used */
const MIN_SLOPE_SECONDS = 300;
/** Their fade comes from the long outings of this many days */
const FADE_DAYS = 365;
const FADE_MIN_HOURS = 2;
const FADE_MIN_OUTINGS = 3;
/**
 * The drift of an outing compares its first third with its last, the fade of
 * a plan its two halves: on a straight line, three quarters of it.
 */
const DRIFT_TO_FADE = 0.75;
const RUNNING_SPORTS = ['RUNNING', 'TRAIL_RUNNING'];
const DAY_MS = 86_400_000;

/**
 * The slope a bin stands for, in percent: steep ground is filed in steps of
 * 5 % by its upper bound (26-30 as 30), 50 holds all beyond 45.
 */
const binSlope = (bin: number) => {
  const steepness = Math.abs(bin);
  return Math.sign(bin) * (steepness <= 25 ? steepness : steepness - 2);
};

@Injectable()
export class RaceCourseService {
  private readonly logger = new Logger(RaceCourseService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly abilities: CaslAbilityFactory,
    @Optional()
    @Inject(COURSE_ROUTE_SENDER)
    private readonly suunto?: CourseRouteSender,
  ) {}

  /** The Suunto account of an athlete a route can be sent to, if any */
  private suuntoAccount(athleteId: number) {
    return this.prisma.providerAccount.findFirst({
      where: { athleteId, provider: 'SUUNTO', status: 'active' },
    });
  }

  /**
   * Sends the course to the Suunto account of the race's athlete, as the
   * file the download gives. In the request, not in a job: it is one call
   * the user waits for, and its failure is theirs to see.
   */
  async sendToSuunto(user: AuthUser, eventId: number): Promise<void> {
    const race = await this.race(user, eventId, 'update');
    const { content } = await this.gpx(user, eventId);
    const account = await this.suuntoAccount(race.athleteId);
    if (!account || !this.suunto)
      throw new ConflictException('NO_SUUNTO_ACCOUNT');
    try {
      await this.suunto.importRoute(account, content);
    } catch (error) {
      this.logger.warn(
        `Suunto refused the course of event ${eventId}: ${error instanceof Error ? error.message : error}`,
      );
      throw new BadGatewayException('SUUNTO_REFUSED');
    }
  }

  /** The race with its course, when the user may act on it */
  private async race(
    user: AuthUser,
    eventId: number,
    action: 'read' | 'update',
  ) {
    const ability = await this.abilities.getFor({ user });
    const event = await this.prisma.event.findFirst({
      where: {
        AND: [
          { eventId, type: 'COMPETITION' },
          accessibleBy(ability, action).Event,
        ],
      },
      select: {
        athleteId: true,
        startDate: true,
        competition: { select: { eventCompetitionId: true, course: true } },
      },
    });
    if (!event?.competition || event.athleteId === null)
      throw new NotFoundException('Race not found');
    return {
      athleteId: event.athleteId,
      startDate: event.startDate,
      eventCompetitionId: event.competition.eventCompetitionId,
      course: event.competition.course,
    };
  }

  /** The speeds the athlete held on each slope before the race */
  private async ownSpeeds(
    athleteId: number,
    before: Date,
  ): Promise<GradeSpeed[]> {
    const until = new Date(Math.min(before.getTime(), Date.now()));
    const rows = await this.prisma.$queryRaw<
      { bin: number; seconds: number; vertical: number }[]
    >`
      SELECT p.bin::int AS bin, sum(p.seconds)::float8 AS seconds,
        sum(p.value * p.seconds / 3600)::float8 AS vertical
      FROM activity_profile_bin p
      JOIN event_activity a ON a.event_activity_id = p.event_activity_id
      JOIN event e ON e.event_id = a.event_id
      WHERE p.kind = 'GRADE'
        AND e.athlete_id = ${athleteId}
        AND e.type = 'ACTIVITY'
        AND e.start_date >= ${new Date(until.getTime() - SPEED_DAYS * DAY_MS)}
        AND e.start_date <= ${until}
        AND a.sport::text IN (${Prisma.join(RUNNING_SPORTS)})
      GROUP BY 1`;
    return rows
      .filter(({ seconds }) => seconds >= MIN_SLOPE_SECONDS)
      .map(({ bin, seconds, vertical }) => {
        const grade = binSlope(bin);
        // Metres over the ground, from the metres climbed and the slope
        return { grade, speed: vertical / (Math.abs(grade) / 100) / seconds };
      });
  }

  /**
   * The share of their time the outings behind the speeds lost to
   * temperature and to altitude, as their normalised speed reckoned it;
   * null when none of them was normalised.
   */
  private async trainingConditions(
    athleteId: number,
    before: Date,
  ): Promise<TrainingConditions | null> {
    const until = new Date(Math.min(before.getTime(), Date.now()));
    const [{ seconds, temperature, altitude }] = await this.prisma.$queryRaw<
      [
        {
          seconds: number | null;
          temperature: number | null;
          altitude: number | null;
        },
      ]
    >`
      SELECT sum(a.moving_time)::float8 AS seconds,
        sum(lost.temperature)::float8 AS temperature,
        sum(lost.altitude)::float8 AS altitude
      FROM event_activity_normalization n
      JOIN event_activity a ON a.event_activity_id = n.event_activity_id
      JOIN event e ON e.event_id = a.event_id
      CROSS JOIN LATERAL (
        SELECT
          coalesce(sum(f.time_seconds) FILTER (WHERE f.factor::text = 'TEMPERATURE'), 0) AS temperature,
          coalesce(sum(f.time_seconds) FILTER (WHERE f.factor::text = 'ALTITUDE'), 0) AS altitude
        FROM event_activity_normalization_factor f
        WHERE f.event_activity_normalization_id = n.event_activity_normalization_id
      ) lost
      WHERE e.athlete_id = ${athleteId}
        AND e.type = 'ACTIVITY'
        AND e.start_date >= ${new Date(until.getTime() - SPEED_DAYS * DAY_MS)}
        AND e.start_date <= ${until}
        AND a.moving_time > 0
        AND a.sport::text IN (${Prisma.join(RUNNING_SPORTS)})`;
    if (!seconds) return null;
    return {
      temperature: (temperature ?? 0) / seconds,
      altitude: (altitude ?? 0) / seconds,
    };
  }

  /** How much the athlete's pace fades on long outings; null without enough */
  private async ownFade(
    athleteId: number,
    before: Date,
  ): Promise<number | null> {
    const until = new Date(Math.min(before.getTime(), Date.now()));
    const [{ outings, drift }] = await this.prisma.$queryRaw<
      [{ outings: number; drift: number | null }]
    >`
      SELECT count(*)::int AS outings,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY p.value)::float8 AS drift
      FROM activity_profile_bin p
      JOIN event_activity a ON a.event_activity_id = p.event_activity_id
      JOIN event e ON e.event_id = a.event_id
      WHERE p.kind = 'DRIFT_PACE'
        AND p.seconds >= ${FADE_MIN_HOURS * 3600}
        AND e.athlete_id = ${athleteId}
        AND e.type = 'ACTIVITY'
        AND e.start_date >= ${new Date(until.getTime() - FADE_DAYS * DAY_MS)}
        AND e.start_date <= ${until}`;
    if (outings < FADE_MIN_OUTINGS || drift === null) return null;
    return Math.min(MAX_PLAN_FADE, Math.max(0, (drift / 100) * DRIFT_TO_FADE));
  }

  private async toDto(
    athleteId: number,
    startDate: Date,
    course: NonNullable<
      Awaited<ReturnType<RaceCourseService['race']>>['course']
    >,
  ): Promise<RaceCourseDto> {
    const [own, ownFade, training, suunto] = await Promise.all([
      this.ownSpeeds(athleteId, startDate),
      this.ownFade(athleteId, startDate),
      this.trainingConditions(athleteId, startDate),
      this.suuntoAccount(athleteId),
    ]);
    const { distance, altitude, latlng } =
      course.profile as unknown as StoredCourseProfile;
    const waypoints = raceWaypointSchema
      .array()
      .parse(course.waypoints) as RaceWaypointDto[];
    // Without a speed of the athlete only a target can be planned: the
    // model then gives the shape, and its level does not matter
    const input = {
      profile: { distance, altitude },
      waypoints,
      speed: speedOnSlope(own, 1),
      fade: course.fade ?? ownFade ?? 0,
      targetSeconds: course.targetSeconds,
    };
    // Heat once a temperature is given, altitude once training is known
    const reckoned = course.temperature !== null || training !== null;
    const conditions = reckoned
      ? raceConditions({
          temperature: course.temperature,
          startAltitude: altitude[0] ?? 0,
          training,
        })
      : undefined;
    const plan =
      own.length || course.targetSeconds
        ? planRace({ ...input, conditions })
        : null;
    const plain =
      plan?.basis === 'estimate' && conditions ? planRace(input) : null;
    // What to take on each leg, from the grams an hour set for the race
    const fueled = plan && {
      ...plan,
      legs: plan.legs.map((leg) => ({
        ...leg,
        carbs:
          course.carbsPerHour === null
            ? null
            : Math.round((leg.movingSeconds / 3600) * course.carbsPerHour),
      })),
    };
    return {
      distance: course.distance,
      climb: course.climb,
      descent: course.descent,
      profile: { distance, altitude, latlng },
      waypoints,
      targetSeconds: course.targetSeconds,
      fade: course.fade,
      carbsPerHour: course.carbsPerHour,
      temperature: course.temperature,
      conditionSeconds:
        plan && plain ? plan.movingSeconds - plain.movingSeconds : null,
      ownFade,
      ownSlopes: own.length,
      sendTo: suunto && this.suunto ? ['suunto'] : [],
      plan: fueled,
    };
  }

  /** The course of a race with its plan; null while it has none */
  async get(user: AuthUser, eventId: number): Promise<RaceCourseDto | null> {
    const race = await this.race(user, eventId, 'read');
    return race.course
      ? this.toDto(race.athleteId, race.startDate, race.course)
      : null;
  }

  /**
   * The race looked back on, from the activity linked to it: the pace of
   * each third and each waypoint against the plan. Null while no activity
   * is linked, or when its recording says too little.
   */
  async review(user: AuthUser, eventId: number): Promise<RaceReviewDto | null> {
    const race = await this.race(user, eventId, 'read');
    const linked = await this.prisma.eventCompetition.findUnique({
      where: { eventCompetitionId: race.eventCompetitionId },
      select: { relatedActivity: { select: { stream: true } } },
    });
    const stored = linked?.relatedActivity?.stream;
    if (!stored) return null;
    const { time, distance, altitude, gap } = uncompressActivityStream(
      stored as unknown as CompressedActivityStream,
    );
    if (!time?.length || !distance?.length) return null;
    const course = race.course
      ? await this.toDto(race.athleteId, race.startDate, race.course)
      : null;
    return raceReview(
      { time, distance, altitude, gap },
      course?.plan && {
        legs: course.plan.legs,
        courseDistance: course.distance,
      },
    );
  }

  /**
   * The course as a GPX file for a watch, its waypoints named with the race
   * time the plan gives them.
   */
  async gpx(
    user: AuthUser,
    eventId: number,
  ): Promise<{ fileName: string; content: string }> {
    const ability = await this.abilities.getFor({ user });
    const event = await this.prisma.event.findFirst({
      where: {
        AND: [
          { eventId, type: 'COMPETITION' },
          accessibleBy(ability, 'read').Event,
        ],
      },
      select: { name: true },
    });
    const race = await this.race(user, eventId, 'read');
    if (!event || !race.course) throw new NotFoundException('Course not found');
    const { plan, waypoints } = await this.toDto(
      race.athleteId,
      race.startDate,
      race.course,
    );
    const arrivals = new Map(
      plan?.legs.map((leg) => [`${leg.name}@${leg.distance}`, leg.arrival]),
    );
    return {
      // A name any file system takes
      fileName: `${event.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'course'}.gpx`,
      content: courseToGpx(
        event.name,
        race.course.profile as unknown as StoredCourseProfile,
        waypoints.map((waypoint) => ({
          name: waypoint.name,
          distance: waypoint.distance,
          arrival: arrivals.get(`${waypoint.name}@${waypoint.distance}`),
        })),
      ),
    };
  }

  /** Sets the course of a race from a GPX file, in place of the one before */
  async upload(
    user: AuthUser,
    eventId: number,
    file: CourseFile | undefined,
  ): Promise<RaceCourseDto> {
    if (!file?.buffer?.length) throw new BadRequestException('GPX_INVALID');
    if (file.size > MAX_COURSE_BYTES)
      throw new PayloadTooLargeException('GPX_LIMIT');
    const race = await this.race(user, eventId, 'update');
    const parsed = courseFromGpx(file.buffer);
    const data = {
      distance: parsed.distance,
      climb: parsed.climb,
      descent: parsed.descent,
      profile: parsed.profile as unknown as Prisma.InputJsonValue,
      waypoints: parsed.waypoints as unknown as Prisma.InputJsonValue,
    };
    // A new course keeps the target time; its waypoints are the file's own
    const course = await this.prisma.raceCourse.upsert({
      where: { eventCompetitionId: race.eventCompetitionId },
      create: { ...data, eventCompetitionId: race.eventCompetitionId },
      update: data,
    });
    return this.toDto(race.athleteId, race.startDate, course);
  }

  /** Changes the waypoints, the target time or the fade of a course */
  async update(
    user: AuthUser,
    eventId: number,
    {
      waypoints,
      targetSeconds,
      fade,
      carbsPerHour,
      temperature,
    }: UpdateRaceCourseDto,
  ): Promise<RaceCourseDto> {
    const race = await this.race(user, eventId, 'update');
    if (!race.course) throw new NotFoundException('Course not found');
    if (waypoints?.some(({ distance }) => distance > race.course!.distance))
      throw new BadRequestException('WAYPOINT_OFF_COURSE');
    const course = await this.prisma.raceCourse.update({
      where: { raceCourseId: race.course.raceCourseId },
      data: {
        ...(waypoints && {
          waypoints: [...waypoints].sort(
            (a, b) => a.distance - b.distance,
          ) as unknown as Prisma.InputJsonValue,
        }),
        ...(targetSeconds !== undefined && { targetSeconds }),
        ...(fade !== undefined && { fade }),
        ...(carbsPerHour !== undefined && { carbsPerHour }),
        ...(temperature !== undefined && { temperature }),
      },
    });
    return this.toDto(race.athleteId, race.startDate, course);
  }

  /** Removes the course of a race, with its plan */
  async remove(user: AuthUser, eventId: number): Promise<void> {
    const race = await this.race(user, eventId, 'update');
    if (!race.course) return;
    await this.prisma.raceCourse.delete({
      where: { raceCourseId: race.course.raceCourseId },
    });
  }
}
