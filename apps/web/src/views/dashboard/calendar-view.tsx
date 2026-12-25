import { useGetMyAthleteQuery } from '@/api/athlete';
import { useGetMyEventsQuery } from '@/api/event';
import { ActivityFeedbackDialog } from '@/components/activity-feedback/activity-feedback-dialog';
import { findUnratedActivity } from '@/components/activity-feedback/unrated-activity';
import { Calendar } from '@/components/calendar/calendar';
import { TeamCalendar } from '@/components/calendar/team-calendar';
import { AthleteDashboardHeader } from '@/components/dashboard/athlete-dashboard-header';
import { SupportCampaignBanner } from '@/components/supporter/support-campaign-banner';
import { SupporterValueCard } from '@/components/supporter/supporter-value-card';
import { useSpaceContext } from '@/contexts/space';
import { useIsMobile } from '@/hooks/use-mobile';
import { useTaskNavigation } from '@/hooks/use-navigation-style';
import { cn } from '@/utils/shadcn';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { ActivityEvent } from '@openathlete/shared';

export function CalendarView() {
  const isMobile = useIsMobile();
  const { space } = useSpaceContext();
  // A coach has no calendar of their own: on a phone the tab is the team's
  return isMobile && space === 'COACH' ? <TeamCalendar /> : <OwnCalendar />;
}

function OwnCalendar() {
  const isMobile = useIsMobile();
  // By task, Today is the home and the calendar is only the calendar
  const byTask = useTaskNavigation();
  const { space } = useSpaceContext();
  const asHome = space === 'ATHLETE' && !isMobile && !byTask;
  const { data: athlete } = useGetMyAthleteQuery();
  const [displayedMonth, setDisplayedMonth] = useState(new Date());
  const [pendingFeedbackEvent, setPendingFeedbackEvent] =
    useState<ActivityEvent | null>(null);
  const [dismissedFeedbackEvents, setDismissedFeedbackEvents] = useState<
    Set<number>
  >(new Set());

  const { startDate, endDate } = useMemo(() => {
    if (isMobile) {
      const start = new Date(
        displayedMonth.getFullYear(),
        displayedMonth.getMonth() - 6,
        1,
      );
      const end = new Date(
        displayedMonth.getFullYear(),
        displayedMonth.getMonth() + 12,
        0,
      );
      end.setHours(23, 59, 59, 999);
      return { startDate: start, endDate: end };
    } else {
      const start = new Date(
        displayedMonth.getFullYear(),
        displayedMonth.getMonth() - 1,
        1,
      );
      const end = new Date(
        displayedMonth.getFullYear(),
        displayedMonth.getMonth() + 2,
        0,
      );
      end.setHours(23, 59, 59, 999);
      return { startDate: start, endDate: end };
    }
  }, [displayedMonth, isMobile]);

  const { data, refetch, isPending } = useGetMyEventsQuery(
    undefined,
    undefined,
    startDate,
    endDate,
  );

  useEffect(() => {
    refetch();
  }, [startDate, endDate, refetch]);

  useEffect(() => {
    // By task, an unrated session waits as a card on Today instead of
    // interrupting the calendar
    if (space !== 'ATHLETE' || byTask || !data || !athlete || isPending) {
      return;
    }
    const unratedActivity = findUnratedActivity(
      data,
      athlete.athleteId,
      new Date(),
      dismissedFeedbackEvents,
    );
    if (unratedActivity && !pendingFeedbackEvent) {
      setPendingFeedbackEvent(unratedActivity);
    }
  }, [
    data,
    space,
    byTask,
    athlete,
    pendingFeedbackEvent,
    isPending,
    dismissedFeedbackEvents,
  ]);

  const handleMonthChange = useCallback((month: Date) => {
    setDisplayedMonth(month);
  }, []);

  const handleFeedbackDialogClose = () => {
    if (pendingFeedbackEvent) {
      setDismissedFeedbackEvents((prev) => {
        const newSet = new Set(prev);
        newSet.add(pendingFeedbackEvent.eventId);
        return newSet;
      });
    }
    setPendingFeedbackEvent(null);
  };

  return (
    <div
      className={cn(
        'w-full flex flex-col h-full',
        isMobile ? 'p-0' : 'p-4 md:p-8',
      )}
    >
      {/* The calendar is the athlete's home on a large screen */}
      {asHome && (
        <>
          <SupportCampaignBanner className="mb-4" />
          <SupporterValueCard className="mb-4" />
          <AthleteDashboardHeader athleteId={athlete?.athleteId} />
        </>
      )}
      <div className="flex-1 min-h-0">
        <Calendar
          events={data}
          athleteId={space === 'ATHLETE' ? athlete?.athleteId : undefined}
          allowCreate={space === 'ATHLETE'}
          onMonthChange={handleMonthChange}
          isLoading={isPending}
        />
      </div>
      {pendingFeedbackEvent && (
        <ActivityFeedbackDialog
          event={pendingFeedbackEvent}
          open={!!pendingFeedbackEvent}
          onClose={handleFeedbackDialogClose}
        />
      )}
    </div>
  );
}
