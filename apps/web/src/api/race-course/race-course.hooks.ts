import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { RaceCourseDto, UpdateRaceCourseDto } from '@openathlete/shared';

import { RaceCourseAPI } from './race-course.api';

const courseKey = (eventId: number) => ['RaceCourseAPI.get', eventId];

export const useRaceCourseQuery = (eventId: number) =>
  useQuery({
    queryKey: courseKey(eventId),
    queryFn: () => RaceCourseAPI.get(eventId),
  });

/** Keyed by the linked activity too: another one is another review */
export const useRaceReviewQuery = (eventId: number, activityId: number) =>
  useQuery({
    queryKey: ['RaceCourseAPI.review', eventId, activityId],
    queryFn: () => RaceCourseAPI.review(eventId),
  });

/** Each change answers with the course and its plan: the page shows it at once */
function useCourseMutation<Input>(
  eventId: number,
  change: (input: Input) => Promise<RaceCourseDto | null>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: (course) => queryClient.setQueryData(courseKey(eventId), course),
  });
}

export const useUploadRaceCourseMutation = (eventId: number) =>
  useCourseMutation(eventId, (file: File) =>
    RaceCourseAPI.upload(eventId, file),
  );

export const useUpdateRaceCourseMutation = (eventId: number) =>
  useCourseMutation(eventId, (body: UpdateRaceCourseDto) =>
    RaceCourseAPI.update(eventId, body),
  );

export const useRemoveRaceCourseMutation = (eventId: number) =>
  useCourseMutation(eventId, async () => {
    await RaceCourseAPI.remove(eventId);
    return null;
  });
