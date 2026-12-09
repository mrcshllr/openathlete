import { Response } from 'express';
import { ZodValidationPipe } from 'nestjs-zod';

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import {
  Feature,
  UpdateRaceCourseDto,
  updateRaceCourseDtoSchema,
} from '@openathlete/shared';

import { RequireFeature } from 'src/modules/subscription/decorators/require-feature.decorator';
import { FeatureAccessGuard } from 'src/modules/subscription/guards/feature-access.guard';

import { AuthUser, JwtUser } from '../../auth/decorators/user.decorator';
import { UserTypeGuard } from '../../auth/guards/user-type.guard';
import {
  CourseFile,
  MAX_COURSE_BYTES,
  RaceCourseService,
} from '../services/race-course.service';

@ApiTags('Events')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), UserTypeGuard, FeatureAccessGuard)
@RequireFeature(Feature.RACE_PLAN)
@Controller('event')
export class RaceCourseController {
  constructor(private readonly service: RaceCourseService) {}

  @Get(':eventId/course')
  @ApiOperation({
    summary: 'Course and pacing plan of a race',
    description:
      "The course of a race (profile sampled every 25 m, climb, descent, waypoints) and its pacing plan: arrival at each waypoint and margin on each cut-off, from the athlete's own speed on each slope over the 12 weeks before, their fade on long outings, and the target time when one is set. Without a target the plan is an estimate. Null while the race has no course.",
  })
  @ApiResponse({ status: 200, description: 'The course, or null' })
  @ApiResponse({ status: 404, description: 'No such race for this user' })
  get(
    @JwtUser() user: AuthUser,
    @Param('eventId', ParseIntPipe) eventId: number,
  ) {
    return this.service.get(user, eventId);
  }

  @Get(':eventId/race-review')
  @ApiOperation({
    summary: 'A race looked back on',
    description:
      'From the activity linked to the race: the mean speed of each third of the time in motion (grade-adjusted when the recording has it), on climbs, on the flat and on descents, the change from the first third to the last, and each waypoint of the plan against the time it was reached. Null while no activity is linked.',
  })
  @ApiResponse({ status: 200, description: 'The review, or null' })
  @ApiResponse({ status: 404, description: 'No such race for this user' })
  review(
    @JwtUser() user: AuthUser,
    @Param('eventId', ParseIntPipe) eventId: number,
  ) {
    return this.service.review(user, eventId);
  }

  @Get(':eventId/course/gpx')
  @ApiOperation({
    summary: 'The course of a race as a GPX file',
    description:
      'The track of the course and its waypoints, each named with the race time the plan gives it, to follow on a watch.',
  })
  @ApiResponse({
    status: 200,
    description: 'The GPX file',
    content: {
      'application/gpx+xml': { schema: { type: 'string', format: 'binary' } },
    },
  })
  @ApiResponse({ status: 404, description: 'No such race, or no course' })
  async gpx(
    @JwtUser() user: AuthUser,
    @Param('eventId', ParseIntPipe) eventId: number,
    @Res() res: Response,
  ) {
    const file = await this.service.gpx(user, eventId);
    res.setHeader('Content-Type', 'application/gpx+xml; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(file.fileName)}"`,
    );
    // Private data: never from a shared cache
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(file.content);
  }

  @Post(':eventId/course/send')
  @HttpCode(204)
  @ApiOperation({
    summary: "Send the course of a race to the athlete's Suunto account",
    description:
      'Imports the course as a route into the Suunto account connected by the athlete of the race, its waypoints named with the race time the plan gives them. The Suunto app then syncs it to the watch. Sending again adds the route again: Suunto has no way to replace one.',
  })
  @ApiResponse({ status: 204, description: 'Sent' })
  @ApiResponse({ status: 404, description: 'No such race, or no course' })
  @ApiResponse({ status: 409, description: 'NO_SUUNTO_ACCOUNT' })
  @ApiResponse({ status: 502, description: 'SUUNTO_REFUSED' })
  async send(
    @JwtUser() user: AuthUser,
    @Param('eventId', ParseIntPipe) eventId: number,
  ) {
    await this.service.sendToSuunto(user, eventId);
  }

  @Put(':eventId/course')
  @ApiOperation({
    summary: 'Set the course of a race from a GPX file',
    description:
      'Multipart `file`: a GPX track or route with altitude, up to 20 MB and 500 km. It replaces the course the race had; the waypoints become those the file names along the track, the target time is kept.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiResponse({ status: 200, description: 'The course with its plan' })
  @ApiResponse({
    status: 400,
    description: 'GPX_INVALID or GPX_NO_ALTITUDE',
  })
  @ApiResponse({ status: 404, description: 'No such race for this user' })
  @ApiResponse({ status: 413, description: 'GPX_LIMIT: too large or too long' })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_COURSE_BYTES, files: 1, fields: 0, parts: 1 },
    }),
  )
  upload(
    @JwtUser() user: AuthUser,
    @Param('eventId', ParseIntPipe) eventId: number,
    @UploadedFile() file: CourseFile | undefined,
  ) {
    return this.service.upload(user, eventId, file);
  }

  @Patch(':eventId/course')
  @ApiOperation({
    summary: 'Change the waypoints, target time or fade of a course',
    description:
      "Waypoints replace the whole list. `targetSeconds` null makes the plan an estimate again; `fade` null goes back to the athlete's own; `temperature` (°C at the start) null leaves heat out of the plan.",
  })
  @ApiResponse({ status: 200, description: 'The course with its plan' })
  @ApiResponse({
    status: 400,
    description: 'Invalid body, or WAYPOINT_OFF_COURSE',
  })
  @ApiResponse({ status: 404, description: 'No such race, or no course' })
  update(
    @JwtUser() user: AuthUser,
    @Param('eventId', ParseIntPipe) eventId: number,
    @Body(new ZodValidationPipe(updateRaceCourseDtoSchema))
    body: UpdateRaceCourseDto,
  ) {
    return this.service.update(user, eventId, body);
  }

  @Delete(':eventId/course')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove the course of a race' })
  @ApiResponse({ status: 204, description: 'Removed, or there was none' })
  @ApiResponse({ status: 404, description: 'No such race for this user' })
  remove(
    @JwtUser() user: AuthUser,
    @Param('eventId', ParseIntPipe) eventId: number,
  ) {
    return this.service.remove(user, eventId);
  }
}
