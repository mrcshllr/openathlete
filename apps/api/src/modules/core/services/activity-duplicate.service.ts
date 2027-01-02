import { Injectable, Logger, Optional } from '@nestjs/common';

import { EventType, Prisma } from '@openathlete/database';

import { CalendarWebSocketService } from '../../calendar/services/calendar-websocket.service';
import { PrismaService } from '../../prisma/services/prisma.service';
import {
  DUPLICATE_START_TOLERANCE_MS,
  DuplicateCandidate,
  SavedActivity,
  activitySource,
  findDuplicateGroups,
  isSameWorkout,
  outranks,
  pickActivityToKeep,
} from '../helpers/activity-duplicates';
import { STREAM_SELECT, streamChannels } from '../helpers/stored-stream';
import { EventService } from './event.service';

type Db = PrismaService | Prisma.TransactionClient;

type GroupedActivity = SavedActivity & {
  eventId: number;
  relatedTrainingId: number | null;
  relatedCompetitionId: number | null;
};

/**
 * One workout synced from two sources (say COROS and Strava) showed twice in
 * the calendar and counted twice in the training load. Imports skip the
 * second copy, and the athlete can remove the copies saved before.
 */
@Injectable()
export class ActivityDuplicateService {
  private readonly logger = new Logger(ActivityDuplicateService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventService,
    @Optional()
    private readonly calendarWebSocketService?: CalendarWebSocketService,
  ) {}

  /**
   * The athlete's activity from another source that records the same
   * workout as `candidate`, if one is saved that `candidate` does not replace.
   */
  async findDuplicate(
    athleteId: number,
    candidate: DuplicateCandidate,
    db: Db = this.prisma,
  ): Promise<{ eventId: number; eventActivityId: number } | null> {
    const copies = await this.findCopies(athleteId, candidate, db);
    const copy = copies.find(
      ({ source }) => !outranks(candidate.source, source),
    );
    return copy
      ? { eventId: copy.eventId, eventActivityId: copy.eventActivityId }
      : null;
  }

  /** Whether `candidate` takes the place of a recording saved before it */
  async replacesCopy(
    athleteId: number,
    candidate: DuplicateCandidate,
    db: Db = this.prisma,
  ): Promise<boolean> {
    const copies = await this.findCopies(athleteId, candidate, db);
    return copies.some(({ source }) => outranks(candidate.source, source));
  }

  private async findCopies(
    athleteId: number,
    candidate: DuplicateCandidate,
    db: Db,
  ) {
    const start = candidate.startDate.getTime();
    if (!Number.isFinite(start)) return [];
    const nearby = await db.event.findMany({
      where: {
        athleteId,
        type: EventType.ACTIVITY,
        startDate: {
          gte: new Date(start - DUPLICATE_START_TOLERANCE_MS),
          lte: new Date(start + DUPLICATE_START_TOLERANCE_MS),
        },
      },
      select: {
        eventId: true,
        startDate: true,
        endDate: true,
        activity: {
          select: {
            eventActivityId: true,
            provider: true,
            externalId: true,
            movingTime: true,
          },
        },
      },
      orderBy: { eventId: 'asc' },
    });
    return nearby.flatMap((event) => {
      if (!event.activity) return [];
      const saved = {
        source: activitySource(event.activity),
        startDate: event.startDate,
        endDate: event.endDate,
        movingTime: event.activity.movingTime,
        eventId: event.eventId,
        eventActivityId: event.activity.eventActivityId,
      };
      return isSameWorkout(candidate, saved) ? [saved] : [];
    });
  }

  /**
   * Removes the copies of a saved activity that it outranks. Comments, answers
   * and links to planned sessions move to it. Called once its
   * series are there: Garmin sends them after the summary, and until then the
   * other copy is the better one. Returns how many were removed.
   */
  async replaceCopies(eventActivityId: number): Promise<number> {
    const activity = await this.prisma.eventActivity.findUnique({
      where: { eventActivityId },
      select: {
        provider: true,
        externalId: true,
        movingTime: true,
        event: { select: { athleteId: true, startDate: true, endDate: true } },
      },
    });
    const athleteId = activity?.event.athleteId;
    if (!activity || !athleteId) return 0;
    const source = activitySource(activity);
    const copies = (
      await this.findCopies(
        athleteId,
        {
          source,
          startDate: activity.event.startDate,
          endDate: activity.event.endDate,
          movingTime: activity.movingTime,
        },
        this.prisma,
      )
    ).filter((copy) => outranks(source, copy.source));
    let removed = 0;
    for (const copy of copies) {
      if (
        !(await this.hasSeries(eventActivityId)) &&
        (await this.hasSeries(copy.eventActivityId))
      )
        continue;
      await this.moveAdditions(eventActivityId, copy.eventActivityId);
      await this.moveOriginalFile(eventActivityId, [copy.eventActivityId]);
      await this.events.removeEvent(copy.eventId, { notify: false });
      removed++;
      this.logger.log(
        `Athlete ${athleteId}: activity ${eventActivityId} (${source}) replaced ${copy.eventActivityId} (${copy.source})`,
      );
    }
    if (removed > 0)
      this.calendarWebSocketService?.notifyWeeklyLoadUpdated(athleteId, {
        reason: 'event_deleted',
      });
    return removed;
  }

  private async hasSeries(eventActivityId: number): Promise<boolean> {
    const activity = await this.prisma.eventActivity.findUnique({
      where: { eventActivityId },
      select: STREAM_SELECT,
    });
    if (!activity) return false;
    // The JSON column wins when it is set, as in readStream()
    return activity.stream !== null
      ? Object.values(activity.stream as object).some(Boolean)
      : streamChannels(activity).length > 0;
  }

  /**
   * Keeps one activity of each group of copies and deletes the others the
   * way deleting an event does. Running it again finds nothing left to do.
   */
  async removeDuplicates(
    athleteId: number,
  ): Promise<{ groups: number; removed: number }> {
    const events = await this.prisma.event.findMany({
      where: { athleteId, type: EventType.ACTIVITY, activity: { isNot: null } },
      select: {
        eventId: true,
        startDate: true,
        endDate: true,
        createdAt: true,
        activity: {
          select: {
            eventActivityId: true,
            provider: true,
            externalId: true,
            movingTime: true,
            relatedTraining: { select: { eventTrainingId: true } },
            relatedCompetition: { select: { eventCompetitionId: true } },
            messageThread: {
              select: { _count: { select: { messages: true } } },
            },
            _count: {
              select: {
                feedbackQuestions: { where: { answerText: { not: null } } },
              },
            },
          },
        },
      },
    });

    const activities: GroupedActivity[] = events.flatMap((event) => {
      const activity = event.activity;
      if (!activity) return [];
      return [
        {
          eventId: event.eventId,
          eventActivityId: activity.eventActivityId,
          source: activitySource(activity),
          startDate: event.startDate,
          endDate: event.endDate,
          movingTime: activity.movingTime,
          createdAt: event.createdAt,
          relatedTrainingId: activity.relatedTraining?.eventTrainingId ?? null,
          relatedCompetitionId:
            activity.relatedCompetition?.eventCompetitionId ?? null,
          linkedToPlan: Boolean(
            activity.relatedTraining || activity.relatedCompetition,
          ),
          hasConversation:
            (activity.messageThread?._count.messages ?? 0) > 0 ||
            activity._count.feedbackQuestions > 0,
        },
      ];
    });

    const groups = findDuplicateGroups(activities);
    let removed = 0;
    for (const group of groups) {
      const kept = pickActivityToKeep(group);
      const others = group.filter((activity) => activity !== kept);
      await this.moveOriginalFile(
        kept.eventActivityId,
        others.map((activity) => activity.eventActivityId),
      );
      for (const activity of others) {
        await this.moveAdditions(
          kept.eventActivityId,
          activity.eventActivityId,
        );
        await this.events.removeEvent(activity.eventId, { notify: false });
        removed++;
      }
    }

    this.logger.log(
      `Athlete ${athleteId}: ${removed} duplicate activities removed in ${groups.length} groups`,
    );
    if (removed > 0) {
      // One refresh for the whole cleanup: the calendar and the training
      // load, which is computed from the remaining activities
      this.calendarWebSocketService?.notifyWeeklyLoadUpdated(athleteId, {
        reason: 'event_deleted',
      });
    }
    return { groups: groups.length, removed };
  }

  /** The original file of a deleted copy moves to a kept one without any */
  private async moveOriginalFile(keptId: number, copyIds: number[]) {
    const files = await this.prisma.activityFile.findMany({
      where: { eventActivityId: { in: [keptId, ...copyIds] } },
      select: { activityFileId: true, eventActivityId: true },
      // FIT first, as the enum declares them: it holds the most
      orderBy: { format: 'asc' },
    });
    if (
      files.length > 0 &&
      !files.some((file) => file.eventActivityId === keptId)
    ) {
      await this.prisma.activityFile.update({
        where: { activityFileId: files[0].activityFileId },
        data: { eventActivityId: keptId },
      });
    }
  }

  /**
   * What the athlete and their coach added to a copy about to be deleted
   * moves to the kept one, unless that has its own: the link to the planned
   * session (which stays done) or race, comments, answers, notes and
   * equipment.
   */
  private async moveAdditions(keptId: number, copyId: number) {
    await this.prisma.$transaction(async (tx) => {
      const read = (eventActivityId: number) =>
        tx.eventActivity.findUniqueOrThrow({
          where: { eventActivityId },
          select: {
            description: true,
            rpe: true,
            carbsPerHour: true,
            stomachTrouble: true,
            isRace: true,
            equipmentId: true,
            equipmentAssignments: { select: { equipmentId: true } },
            databaseFile: { select: { eventActivityFileId: true } },
            feedbackSkipped: true,
            feedbackAnalyzedAt: true,
            strengthLog: true,
            relatedTraining: { select: { eventTrainingId: true } },
            relatedCompetition: { select: { eventCompetitionId: true } },
            messageThread: { select: { messageThreadId: true } },
            feedbackEmbedding: {
              select: { activityFeedbackEmbeddingId: true },
            },
            feedbackQuestions: { select: { answerText: true } },
          },
        });
      const kept = await read(keptId);
      const copy = await read(copyId);

      if (copy.relatedTraining && !kept.relatedTraining)
        await tx.eventTraining.update({
          where: { eventTrainingId: copy.relatedTraining.eventTrainingId },
          data: { relatedActivityId: keptId },
        });
      if (copy.relatedCompetition && !kept.relatedCompetition)
        await tx.eventCompetition.update({
          where: {
            eventCompetitionId: copy.relatedCompetition.eventCompetitionId,
          },
          data: { relatedActivityId: keptId },
        });

      if (copy.messageThread && !kept.messageThread)
        await tx.messageThread.update({
          where: { messageThreadId: copy.messageThread.messageThreadId },
          data: { eventActivityId: keptId },
        });
      else if (copy.messageThread && kept.messageThread)
        await this.mergeThreads(
          tx,
          kept.messageThread.messageThreadId,
          copy.messageThread.messageThreadId,
        );

      const answered = (activity: typeof kept) =>
        activity.feedbackQuestions.some(({ answerText }) => answerText);
      const takesAnswers =
        copy.feedbackQuestions.length > 0 &&
        (kept.feedbackQuestions.length === 0 ||
          (answered(copy) && !answered(kept)));
      if (takesAnswers) {
        await tx.activityFeedbackQuestion.deleteMany({
          where: { eventActivityId: keptId },
        });
        await tx.activityFeedbackQuestion.updateMany({
          where: { eventActivityId: copyId },
          data: { eventActivityId: keptId },
        });
        if (copy.feedbackEmbedding && !kept.feedbackEmbedding)
          await tx.activityFeedbackEmbedding.update({
            where: {
              activityFeedbackEmbeddingId:
                copy.feedbackEmbedding.activityFeedbackEmbeddingId,
            },
            data: { eventActivityId: keptId },
          });
      }
      await tx.athleteInjury.updateMany({
        where: { sourceActivityId: copyId },
        data: { sourceActivityId: keptId },
      });
      await tx.garminPersonalItem.updateMany({
        where: { eventActivityId: copyId },
        data: { eventActivityId: keptId },
      });

      if (
        copy.equipmentAssignments.length > 0 &&
        kept.equipmentAssignments.length === 0
      )
        await tx.eventActivityEquipment.updateMany({
          where: { eventActivityId: copyId },
          data: { eventActivityId: keptId },
        });
      if (copy.databaseFile && !kept.databaseFile)
        await tx.eventActivityFile.update({
          where: { eventActivityFileId: copy.databaseFile.eventActivityFileId },
          data: { eventActivityId: keptId },
        });

      await tx.eventActivity.update({
        where: { eventActivityId: keptId },
        data: {
          description: kept.description || copy.description,
          rpe: kept.rpe ?? copy.rpe,
          carbsPerHour: kept.carbsPerHour ?? copy.carbsPerHour,
          stomachTrouble: kept.stomachTrouble ?? copy.stomachTrouble,
          isRace: kept.isRace || copy.isRace,
          equipmentId: kept.equipmentId ?? copy.equipmentId,
          feedbackSkipped: kept.feedbackSkipped || copy.feedbackSkipped,
          ...(takesAnswers
            ? { feedbackAnalyzedAt: copy.feedbackAnalyzedAt }
            : {}),
          ...(kept.strengthLog === null && copy.strengthLog !== null
            ? { strengthLog: copy.strengthLog as Prisma.InputJsonValue }
            : {}),
        },
      });
    });
  }

  /** Both copies have comments: one conversation, with everyone in it */
  private async mergeThreads(
    tx: Prisma.TransactionClient,
    keptId: number,
    copyId: number,
  ) {
    const participants = await tx.messageThreadParticipant.findMany({
      where: { messageThreadId: copyId },
      select: { userId: true, lastReadAt: true, lastNotificationAt: true },
    });
    await tx.messageThreadParticipant.createMany({
      data: participants.map((participant) => ({
        ...participant,
        messageThreadId: keptId,
      })),
      skipDuplicates: true,
    });
    await tx.message.updateMany({
      where: { messageThreadId: copyId },
      data: { messageThreadId: keptId },
    });
    await tx.storedFile.updateMany({
      where: { messageThreadId: copyId },
      data: { messageThreadId: keptId },
    });
    await tx.messageThread.delete({ where: { messageThreadId: copyId } });
  }
}
