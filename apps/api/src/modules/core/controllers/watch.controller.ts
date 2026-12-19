import { ZodValidationPipe } from 'nestjs-zod';

import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import {
  WatchTodayQuery,
  WatchTodayResponse,
  watchTodayQuerySchema,
} from '@openathlete/shared';

import { AuthUser, JwtUser } from '../../auth/decorators/user.decorator';
import { UserTypeGuard } from '../../auth/guards/user-type.guard';
import { WatchService } from '../services/watch.service';

@ApiTags('Watch')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), UserTypeGuard)
@Controller('watch')
export class WatchController {
  constructor(private readonly service: WatchService) {}

  @Get('today')
  @ApiOperation({
    summary: "A day's sessions for a watch app",
    description:
      "The signed-in athlete's planned sessions of a day, each with its steps as a watch can follow them (durations in seconds or meters, targets as absolute ranges in bpm, watts, m/s or rpm, converted as for Garmin), and the athlete's zones and reference values (HR max, threshold, FTP, threshold pace). The day is the watch's own calendar day.",
  })
  @ApiQuery({ name: 'date', example: '2026-12-19' })
  @ApiResponse({ status: 200, description: 'The sessions, zones and values' })
  @ApiResponse({ status: 403, description: 'The user is not an athlete' })
  today(
    @JwtUser() user: AuthUser,
    @Query(new ZodValidationPipe(watchTodayQuerySchema)) query: WatchTodayQuery,
  ): Promise<WatchTodayResponse> {
    return this.service.today(user, query.date);
  }
}
