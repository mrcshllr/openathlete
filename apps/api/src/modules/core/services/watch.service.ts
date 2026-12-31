import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { MetricType, Prisma, SportType } from '@openathlete/database';
import {
  RenameWatchPresetDto,
  SaveWatchPresetDto,
  SaveWatchSportSettingsDto,
  WATCH_MAX_PRESETS,
  WatchPreset,
  WatchPresetsResponse,
  WatchSession,
  WatchSettingsResponse,
  WatchSport,
  WatchSportSettingsEntry,
  WatchTodayResponse,
  WatchWorkoutStep,
  mapPrismaWorkoutToDto,
  watchPresetSchema,
  watchSportSchema,
  watchSportSettingsSchema,
} from '@openathlete/shared';

import { AuthUser } from 'src/modules/auth/decorators/user.decorator';
import { PrismaService } from 'src/modules/prisma/services/prisma.service';
import type {
  GarminMetrics,
  GarminZone,
} from 'src/modules/providers-sync/mapping/garmin-helpers';
import { mapWorkoutDtoToGarmin } from 'src/modules/providers-sync/mapping/garmin.mapper';

import { notExcludedRecord } from '../helpers/not-excluded-record';

/** The references a watch needs for zones, targets and graded pace */
const WATCH_METRICS: MetricType[] = [
  MetricType.VMA,
  MetricType.PACE_THRESHOLD,
  MetricType.FTP_RUNNING,
  MetricType.FTP_CYCLING,
  MetricType.CRITICAL_POWER_RUNNING,
  MetricType.CRITICAL_POWER_CYCLING,
  MetricType.HR_MAX,
  MetricType.HR_THRESHOLD,
  MetricType.HR_REST,
  MetricType.HR_RESERVE,
];

/** Seconds the watch compares the day's best power over */
const WATCH_POWER_SPANS = [5, 60, 300, 1200];

const DAY_MS = 24 * 60 * 60 * 1000;

/** The days after the one asked for whose sessions come along */
const UPCOMING_DAYS = 7;

/**
 * What a watch app needs to record a day: the planned sessions with steps it
 * can follow, and the athlete's zones and reference values. The targets are
 * converted as for Garmin (absolute ranges), so a session reads the same on
 * every watch.
 */
@Injectable()
export class WatchService {
  constructor(private readonly prisma: PrismaService) {}

  private athleteId(user: AuthUser): number {
    const athleteId = user.athlete?.athleteId;
    if (!athleteId) {
      throw new ForbiddenException('Only an athlete records sessions');
    }
    return athleteId;
  }

  /** The sports set up so far, on the watch or in the app */
  async settings(user: AuthUser): Promise<WatchSettingsResponse> {
    const rows = await this.prisma.watchSportSettings.findMany({
      where: { athleteId: this.athleteId(user) },
      orderBy: { sport: 'asc' },
    });
    return { sports: rows.flatMap((row) => toSettingsEntry(row) ?? []) };
  }

  /**
   * Saves a sport's settings unless newer ones are stored, and answers with
   * those that stand: a watch that was offline learns that way that the app
   * changed them since.
   */
  async saveSettings(
    user: AuthUser,
    sport: WatchSport,
    { settings, changedAt }: SaveWatchSportSettingsDto,
  ): Promise<WatchSportSettingsEntry> {
    const athleteId = this.athleteId(user);
    const now = new Date();
    const claimed = changedAt ? new Date(changedAt) : now;
    // A watch ahead of time must not win over every later change
    const changed = claimed > now ? now : claimed;

    const created = await this.prisma.watchSportSettings.createMany({
      data: { athleteId, sport, settings, changedAt: changed },
      skipDuplicates: true,
    });
    if (created.count === 0) {
      // The condition is in the write itself, so two devices saving at once
      // cannot leave the older settings
      await this.prisma.watchSportSettings.updateMany({
        where: { athleteId, sport, changedAt: { lt: changed } },
        data: { settings, changedAt: changed },
      });
    }
    const stored = await this.prisma.watchSportSettings.findUniqueOrThrow({
      where: { athleteId_sport: { athleteId, sport } },
    });
    return (
      toSettingsEntry(stored) ?? {
        sport,
        settings,
        changedAt: changed.toISOString(),
      }
    );
  }

  async presets(user: AuthUser): Promise<WatchPresetsResponse> {
    const rows = await this.prisma.watchPreset.findMany({
      where: { athleteId: this.athleteId(user) },
      orderBy: { watchPresetId: 'asc' },
    });
    return {
      presets: rows.flatMap((row) => {
        const preset = watchPresetSchema.safeParse(row);
        return preset.success ? [preset.data] : [];
      }),
    };
  }

  async createPreset(
    user: AuthUser,
    { name, pages }: SaveWatchPresetDto,
  ): Promise<WatchPreset> {
    const athleteId = this.athleteId(user);
    const count = await this.prisma.watchPreset.count({ where: { athleteId } });
    if (count >= WATCH_MAX_PRESETS)
      throw new BadRequestException(`At most ${WATCH_MAX_PRESETS} presets`);
    const row = await this.prisma.watchPreset.create({
      data: { athleteId, name, pages },
    });
    return watchPresetSchema.parse(row);
  }

  async renamePreset(
    user: AuthUser,
    watchPresetId: number,
    { name }: RenameWatchPresetDto,
  ): Promise<WatchPreset> {
    const where = { watchPresetId, athleteId: this.athleteId(user) };
    const { count } = await this.prisma.watchPreset.updateMany({
      where,
      data: { name },
    });
    if (count === 0) throw new NotFoundException('No such preset');
    return watchPresetSchema.parse(
      await this.prisma.watchPreset.findFirstOrThrow({ where }),
    );
  }

  async deletePreset(user: AuthUser, watchPresetId: number): Promise<void> {
    const { count } = await this.prisma.watchPreset.deleteMany({
      where: { watchPresetId, athleteId: this.athleteId(user) },
    });
    if (count === 0) throw new NotFoundException('No such preset');
  }

  async today(user: AuthUser, date: string): Promise<WatchTodayResponse> {
    const athleteId = this.athleteId(user);
    // Planned sessions are stored at UTC midnight of their day
    const start = new Date(`${date}T00:00:00.000Z`);
    const end = new Date(start.getTime() + (1 + UPCOMING_DAYS) * DAY_MS);

    const [events, metricRows, zoneRows, powerRecords] = await Promise.all([
      this.prisma.event.findMany({
        where: {
          athleteId,
          type: 'TRAINING',
          startDate: { gte: start, lt: end },
        },
        orderBy: [{ startDate: 'asc' }, { eventId: 'asc' }],
        include: {
          training: {
            include: {
              workout: {
                include: {
                  steps: {
                    // Steps of a repeat come through their block
                    where: { repeatParentId: null },
                    include: {
                      targets: true,
                      repeatBlock: {
                        include: {
                          childSteps: {
                            include: { targets: true },
                            orderBy: { orderIndex: 'asc' },
                          },
                        },
                      },
                    },
                    orderBy: { orderIndex: 'asc' },
                  },
                },
              },
            },
          },
        },
      }),
      this.prisma.athleteMetric.findMany({
        where: { athleteId, type: { in: WATCH_METRICS } },
        orderBy: [{ type: 'asc' }, { date: 'desc' }],
        distinct: ['type'],
        select: { type: true, value: true },
      }),
      this.prisma.trainingZone.findMany({
        where: { athleteId },
        orderBy: { index: 'asc' },
        select: {
          trainingZoneId: true,
          name: true,
          type: true,
          values: { select: { min: true, max: true, sports: true } },
        },
      }),
      this.powerRecords(athleteId),
    ]);

    const metrics: GarminMetrics = Object.fromEntries(
      metricRows.map((row) => [row.type, { value: row.value }]),
    );
    const garminZones = zoneRows as unknown as GarminZone[];

    const planned: WatchSession[] = events.flatMap((event) => {
      if (!event.training) return [];
      const sport = event.training.sport as SportType;
      const steps = event.training.workout
        ? (mapWorkoutDtoToGarmin(
            mapPrismaWorkoutToDto(event.training.workout),
            sport,
            event.name,
            event.training.description,
            { metrics, zones: garminZones },
          ).segments[0]?.steps ?? [])
        : [];
      return [
        {
          eventId: event.eventId,
          date: event.startDate.toISOString().slice(0, 10),
          name: event.name,
          sport,
          description: event.training.description,
          goalDuration: event.training.goalDuration,
          goalDistance: event.training.goalDistance,
          goalAscent: event.training.goalElevationGain,
          steps: steps.map(toWatchStep),
        },
      ];
    });

    const zones: WatchTodayResponse['zones'] = {
      HEARTRATE: [],
      POWER: [],
      PACE: [],
    };
    for (const zone of zoneRows) {
      for (const value of zone.values) {
        zones[zone.type].push({
          name: zone.name,
          min: value.min,
          max: value.max,
          sports: value.sports,
        });
      }
    }

    return {
      sessions: planned.filter((session) => session.date === date),
      upcoming: planned.filter((session) => session.date !== date),
      metrics: Object.fromEntries(
        metricRows.map((row) => [row.type, row.value]),
      ),
      zones,
      powerRecords,
    };
  }

  private powerRecords(
    athleteId: number,
  ): Promise<WatchTodayResponse['powerRecords']> {
    return this.prisma.$queryRaw`
      SELECT a.sport::text AS sport, r.duration AS seconds,
        max(r.value) AS watts
      FROM record r
      JOIN event_activity a ON a.event_activity_id = r.event_activity_id
      WHERE r.athlete_id = ${athleteId} AND r.type = 'POWER'
        AND r.duration IN (${Prisma.join(WATCH_POWER_SPANS)})
        AND ${notExcludedRecord}
      GROUP BY a.sport, r.duration
      ORDER BY a.sport, r.duration`;
  }
}

/** Null for what this version cannot read: the watch keeps its own then */
function toSettingsEntry(row: {
  sport: string;
  settings: unknown;
  changedAt: Date;
}): WatchSportSettingsEntry | null {
  const sport = watchSportSchema.safeParse(row.sport);
  const settings = watchSportSettingsSchema.safeParse(row.settings);
  if (!sport.success || !settings.success) return null;
  return {
    sport: sport.data,
    settings: settings.data,
    changedAt: row.changedAt.toISOString(),
  };
}

type GarminStep = ReturnType<
  typeof mapWorkoutDtoToGarmin
>['segments'][number]['steps'][number];

/** Garmin's step, without what a watch app does not read */
function toWatchStep(step: GarminStep): WatchWorkoutStep {
  if (step.type === 'WorkoutRepeatStep') {
    return {
      type: 'WorkoutRepeatStep',
      stepOrder: step.stepOrder,
      repeatValue: step.repeatValue,
      steps: step.steps.map(toWatchStep),
    };
  }
  return {
    type: 'WorkoutStep',
    stepOrder: step.stepOrder,
    intensity: step.intensity,
    description: step.description ?? '',
    durationType: step.durationType,
    durationValue: step.durationValue,
    targetType: step.targetType,
    targetValueLow: step.targetValueLow,
    targetValueHigh: step.targetValueHigh,
    targetValueType: step.targetValueType,
  };
}
