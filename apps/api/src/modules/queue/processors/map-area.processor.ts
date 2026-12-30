import { Job } from 'bullmq';

import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Optional, forwardRef } from '@nestjs/common';

import { AnalyticsService } from 'src/modules/analytics/analytics.service';
import { reportJobFailure } from 'src/modules/analytics/job-failure';

import { MapAreaBuildService } from '../../core/services/map-area/map-area-build.service';
import { MapAreaJobData } from '../queue.service';

/** Cuts the vector maps of the watch out of the packages, one at a time */
@Processor('map-area', { concurrency: 1 })
export class MapAreaProcessor extends WorkerHost {
  constructor(
    @Inject(forwardRef(() => MapAreaBuildService))
    private readonly maps: MapAreaBuildService,
    @Optional() private readonly analytics?: AnalyticsService,
  ) {
    super();
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<MapAreaJobData>, error: Error) {
    reportJobFailure(this.analytics, job, error);
    if (job.attemptsMade >= (job.opts.attempts ?? 1))
      await this.maps.markFailed(job.data.mapAreaId, job.data.version);
  }

  async process(job: Job<MapAreaJobData>): Promise<void> {
    await this.maps.build(job.data.mapAreaId, job.data.version);
  }
}
