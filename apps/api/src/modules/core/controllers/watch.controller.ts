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
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import {
  RenameWatchPresetDto,
  SaveWatchPresetDto,
  SaveWatchSportSettingsDto,
  WatchPreset,
  WatchPresetsResponse,
  WatchSettingsResponse,
  WatchSport,
  WatchSportSettingsEntry,
  WatchTodayQuery,
  WatchTodayResponse,
  renameWatchPresetSchema,
  saveWatchPresetSchema,
  saveWatchSportSettingsSchema,
  watchSportSchema,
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
      "The signed-in athlete's planned sessions of a day and, as `upcoming`, of the 7 days after it, each with its steps as a watch can follow them (durations in seconds or meters, targets as absolute ranges in bpm, watts, m/s or rpm, converted as for Garmin), and the athlete's zones and reference values (HR max, threshold, FTP, threshold pace). The day is the watch's own calendar day.",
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

  @Get('settings')
  @ApiOperation({
    summary: 'How the watch app records each sport',
    description:
      'Data pages, automatic lap, map, alerts and alarms of the sports the athlete set up, on the watch or in the app. A sport left out is on its defaults.',
  })
  @ApiResponse({ status: 200, description: 'The settings by sport' })
  @ApiResponse({ status: 403, description: 'The user is not an athlete' })
  settings(@JwtUser() user: AuthUser): Promise<WatchSettingsResponse> {
    return this.service.settings(user);
  }

  @Put('settings/:sport')
  @ApiOperation({
    summary: "Saves a sport's watch settings",
    description:
      'The latest change wins: settings older than the stored ones (changedAt) are not saved. The answer holds those that stand.',
  })
  @ApiParam({ name: 'sport', example: 'trailRunning' })
  @ApiResponse({ status: 200, description: 'The settings that stand' })
  @ApiResponse({ status: 400, description: 'Unknown sport or bad settings' })
  @ApiResponse({ status: 403, description: 'The user is not an athlete' })
  saveSettings(
    @JwtUser() user: AuthUser,
    @Param('sport', new ZodValidationPipe(watchSportSchema)) sport: WatchSport,
    @Body(new ZodValidationPipe(saveWatchSportSettingsSchema))
    body: SaveWatchSportSettingsDto,
  ): Promise<WatchSportSettingsEntry> {
    return this.service.saveSettings(user, sport, body);
  }

  @Get('presets')
  @ApiOperation({
    summary: 'The data pages saved under a name',
    description: 'For any sport, the latest last.',
  })
  @ApiResponse({ status: 200, description: 'The presets' })
  @ApiResponse({ status: 403, description: 'The user is not an athlete' })
  presets(@JwtUser() user: AuthUser): Promise<WatchPresetsResponse> {
    return this.service.presets(user);
  }

  @Post('presets')
  @ApiOperation({ summary: 'Saves data pages under a name' })
  @ApiResponse({ status: 201, description: 'The preset' })
  @ApiResponse({ status: 400, description: 'Bad pages, or too many presets' })
  @ApiResponse({ status: 403, description: 'The user is not an athlete' })
  createPreset(
    @JwtUser() user: AuthUser,
    @Body(new ZodValidationPipe(saveWatchPresetSchema))
    body: SaveWatchPresetDto,
  ): Promise<WatchPreset> {
    return this.service.createPreset(user, body);
  }

  @Patch('presets/:id')
  @ApiOperation({ summary: 'Renames a preset' })
  @ApiParam({ name: 'id', example: 12 })
  @ApiResponse({ status: 200, description: 'The preset' })
  @ApiResponse({ status: 404, description: 'No such preset of the athlete' })
  renamePreset(
    @JwtUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(renameWatchPresetSchema))
    body: RenameWatchPresetDto,
  ): Promise<WatchPreset> {
    return this.service.renamePreset(user, id, body);
  }

  @Delete('presets/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Deletes a preset; pages made of it stay' })
  @ApiParam({ name: 'id', example: 12 })
  @ApiResponse({ status: 204, description: 'Deleted' })
  @ApiResponse({ status: 404, description: 'No such preset of the athlete' })
  deletePreset(
    @JwtUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.service.deletePreset(user, id);
  }
}
