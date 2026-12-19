import {
  ActivityEvent,
  ActivityFeedbackQuestion,
  EVENT_TYPE,
  Event,
} from '@openathlete/shared';

const DAY = 24 * 60 * 60 * 1000;

/**
 * The athlete's activity of the last 24 hours whose questions are all still
 * open, and that they neither skipped nor put aside in this visit.
 */
export function findUnratedActivity(
  events: Event[] | undefined,
  athleteId: number | undefined,
  now: Date,
  dismissed: ReadonlySet<number> = new Set(),
): ActivityEvent | undefined {
  if (!events || athleteId === undefined) return undefined;
  const since = new Date(now.getTime() - DAY);
  return events.find((event): event is ActivityEvent => {
    if (event.type !== EVENT_TYPE.ACTIVITY) return false;
    const activity = event as ActivityEvent;
    if (dismissed.has(activity.eventId)) return false;
    if (activity.athleteId !== athleteId) return false;
    const end = new Date(activity.endDate);
    if (end < since || end > now) return false;
    const questions = activity.feedbackQuestions ?? [];
    if (questions.length === 0) return false;
    if ((activity as { feedbackSkipped?: boolean }).feedbackSkipped === true) {
      return false;
    }
    return questions.every(
      (question: ActivityFeedbackQuestion) => question.answerText === null,
    );
  });
}
