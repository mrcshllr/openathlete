import { useGetMyAthleteQuery } from '@/api/athlete';
import { useGetEventStreamQuery } from '@/api/event';
import { EventAPI } from '@/api/event/event.api';
import { useCreateRouteMutation } from '@/api/route';
import { m } from '@/paraglide/messages';
import { routesPath } from '@/routes/paths';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { ActivityEvent } from '@openathlete/shared';

import { activityFileName } from './activity-file-name';
import {
  ACTIVITY_STREAM_KEYS,
  ACTIVITY_STREAM_RESOLUTION,
} from './activity-stream-keys';

/**
 * Makes a route of the track of an activity, to follow it again on the
 * watch, and opens it. Only for the athlete's own activities with a track:
 * a coach has no routes for them.
 */
export function useSaveAsRoute(event: ActivityEvent | undefined) {
  const navigate = useNavigate();
  const { data: athlete } = useGetMyAthleteQuery();
  const { data: stream } = useGetEventStreamQuery(
    event?.eventId ?? 0,
    ACTIVITY_STREAM_RESOLUTION,
    ACTIVITY_STREAM_KEYS,
    !!event,
  );
  const create = useCreateRouteMutation();
  const [saving, setSaving] = useState(false);
  if (
    !event ||
    athlete?.athleteId !== event.athleteId ||
    !stream?.latlng?.some((point) => point.length === 2)
  )
    return null;

  const run = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const track = await EventAPI.getEventGpx(event.eventId);
      const route = await create.mutateAsync(
        new File([track], activityFileName(event, 'gpx')),
      );
      navigate(routesPath(route.routeId));
    } catch {
      toast.error(m.routes_from_activity_failed());
    } finally {
      setSaving(false);
    }
  };
  return { saving, run };
}
