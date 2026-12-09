import client, { routes } from '@/utils/axios';

import {
  RaceCourseDto,
  RaceReviewDto,
  UpdateRaceCourseDto,
} from '@openathlete/shared';

export class RaceCourseAPI {
  /** The course of a race with its plan; null while it has none */
  static async get(eventId: number): Promise<RaceCourseDto | null> {
    const res = await client.get<RaceCourseDto | null>(
      routes.event.course(eventId),
    );
    // An empty body, not the word null, when there is no course
    return res.data || null;
  }

  /** The race looked back on; null while no activity is linked to it */
  static async review(eventId: number): Promise<RaceReviewDto | null> {
    const res = await client.get<RaceReviewDto | null>(
      routes.event.raceReview(eventId),
    );
    return res.data || null;
  }

  /** The course with the plan in its waypoints, as a GPX file for a watch */
  static async gpx(eventId: number): Promise<Blob> {
    const res = await client.get(routes.event.courseGpx(eventId), {
      responseType: 'blob',
    });
    return res.data;
  }

  /** Imports the course as a route into the athlete's Suunto account */
  static async sendToSuunto(eventId: number): Promise<void> {
    await client.post(routes.event.courseSend(eventId));
  }

  /** A GPX track or route as the course of the race */
  static async upload(eventId: number, file: File): Promise<RaceCourseDto> {
    const body = new FormData();
    body.append('file', file);
    const res = await client.put<RaceCourseDto>(
      routes.event.course(eventId),
      body,
    );
    return res.data;
  }

  static async update(
    eventId: number,
    body: UpdateRaceCourseDto,
  ): Promise<RaceCourseDto> {
    const res = await client.patch<RaceCourseDto>(
      routes.event.course(eventId),
      body,
    );
    return res.data;
  }

  static async remove(eventId: number): Promise<void> {
    await client.delete(routes.event.course(eventId));
  }
}
