import { Job } from 'bullmq';

import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Optional, forwardRef } from '@nestjs/common';

import { AnalyticsService } from 'src/modules/analytics/analytics.service';
import { reportJobFailure } from 'src/modules/analytics/job-failure';

import { RouteMapService } from '../../core/services/route-map/route-map.service';
import { RouteMapJobData } from '../queue.service';

/**
 * Builds the offline maps of routes. One at a time: the tiles come from
 * public servers, and a retry goes on where the last run stopped.
 */
@Processor('route-map', { concurrency: 1 })
export class RouteMapProcessor extends WorkerHost {
  constructor(
    @Inject(forwardRef(() => RouteMapService))
    private readonly maps: RouteMapService,
    @Optional() private readonly analytics?: AnalyticsService,
  ) {
    super();
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<RouteMapJobData>, error: Error) {
    reportJobFailure(this.analytics, job, error);
    if (job.attemptsMade >= (job.opts.attempts ?? 1))
      await this.maps.markFailed(job.data.routeId, job.data.version);
  }

  async process(job: Job<RouteMapJobData>): Promise<void> {
    await this.maps.build(job.data.routeId, job.data.version);
  }
}
