import { Request, Response } from 'express';
import { ZodValidationPipe } from 'nestjs-zod';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';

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
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import {
  CreateMapAreaDto,
  MapAreaPart,
  MapPlaceQuery,
  ReportMapAreasDto,
  SaveWatchMapSettingsDto,
  UpdateMapAreaDto,
  createMapAreaDtoSchema,
  mapPlaceQuerySchema,
  reportMapAreasDtoSchema,
  saveWatchMapSettingsDtoSchema,
  updateMapAreaDtoSchema,
} from '@openathlete/shared';

import { RATE_LIMITS } from 'src/common/security/rate-limits';

import { AuthUser, JwtUser } from '../../auth/decorators/user.decorator';
import { UserTypeGuard } from '../../auth/guards/user-type.guard';
import { byteRange } from '../helpers/byte-range';
import { MapAreaService } from '../services/map-area/map-area.service';
import { MapPlaceService } from '../services/map-area/map-place.service';

@ApiTags('Map areas')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), UserTypeGuard)
@Controller('map-area')
export class MapAreaController {
  constructor(
    private readonly service: MapAreaService,
    private readonly places: MapPlaceService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'The vector maps for the watch',
    description:
      'The areas the athlete chose, how far each is on the server and on the watch, and which kind of map the watch shows.',
  })
  @ApiResponse({ status: 200, description: 'The areas and the map kind' })
  @ApiResponse({ status: 403, description: 'The user is not an athlete' })
  list(@JwtUser() user: AuthUser) {
    return this.service.list(user);
  }

  @Post()
  @ApiOperation({
    summary: 'Choose a map area',
    description:
      'A rectangle of up to 60 by 60 km, or a strip along a route. It is cut out of the map packages in the background, then the watch loads it.',
  })
  @ApiResponse({ status: 201, description: 'The area, being cut' })
  @ApiResponse({ status: 400, description: 'Invalid, or MAP_AREA_TOO_LARGE' })
  @ApiResponse({ status: 404, description: 'No such route of this athlete' })
  @ApiResponse({ status: 409, description: 'MAP_AREA_LIMIT: too many areas' })
  create(
    @JwtUser() user: AuthUser,
    @Body(new ZodValidationPipe(createMapAreaDtoSchema)) body: CreateMapAreaDto,
  ) {
    return this.service.create(user, body);
  }

  @Get('coverage')
  @ApiOperation({ summary: 'Where there are vector maps' })
  @ApiResponse({ status: 200, description: 'The regions' })
  @ApiResponse({
    status: 503,
    description: 'MAP_PACKAGES_UNAVAILABLE: the packages cannot be reached',
  })
  coverage() {
    return this.service.coverage();
  }

  @Get('places')
  @Throttle(RATE_LIMITS.accountLookup)
  @ApiOperation({
    summary: 'Find a place by its name',
    description:
      'Within the regions there are maps of. Asks the search of OpenStreetMap (Nominatim), so call it when the athlete submits, not while they type.',
  })
  @ApiResponse({ status: 200, description: 'Up to 8 places' })
  @ApiResponse({
    status: 502,
    description: 'PLACE_SEARCH_UNAVAILABLE: the search does not answer',
  })
  search(
    @Query(new ZodValidationPipe(mapPlaceQuerySchema)) query: MapPlaceQuery,
  ) {
    return this.places.search(query);
  }

  @Put('watch')
  @HttpCode(204)
  @ApiOperation({
    summary: 'What the watch holds',
    description:
      'Sent by the watch: each area with its version and the percent loaded. An area left out is not on the watch.',
  })
  @ApiResponse({ status: 204, description: 'Noted' })
  report(
    @JwtUser() user: AuthUser,
    @Body(new ZodValidationPipe(reportMapAreasDtoSchema))
    body: ReportMapAreasDto,
  ) {
    return this.service.report(user, body);
  }

  @Put('settings')
  @ApiOperation({
    summary: 'Which kind of map the watch shows',
    description:
      'The latest change wins: one older than the stored one (changedAt) is not saved. The answer holds the one that stands.',
  })
  @ApiResponse({ status: 200, description: 'The kind that stands' })
  saveSettings(
    @JwtUser() user: AuthUser,
    @Body(new ZodValidationPipe(saveWatchMapSettingsDtoSchema))
    body: SaveWatchMapSettingsDto,
  ) {
    return this.service.saveSettings(user, body);
  }

  @Patch(':mapAreaId')
  @ApiOperation({
    summary: 'Rename an area, change what is marked on it or its shape',
    description:
      'Name and places need no new map. Another shape is cut anew; the watch keeps the old map until it has the new one.',
  })
  @ApiResponse({ status: 200, description: 'The area' })
  @ApiResponse({ status: 400, description: 'Invalid, or MAP_AREA_TOO_LARGE' })
  @ApiResponse({ status: 404, description: 'No such area of this athlete' })
  update(
    @JwtUser() user: AuthUser,
    @Param('mapAreaId', ParseIntPipe) mapAreaId: number,
    @Body(new ZodValidationPipe(updateMapAreaDtoSchema)) body: UpdateMapAreaDto,
  ) {
    return this.service.update(user, mapAreaId, body);
  }

  @Post(':mapAreaId/rebuild')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cut an area anew from the current map data' })
  @ApiResponse({ status: 200, description: 'The area, being cut' })
  @ApiResponse({ status: 404, description: 'No such area of this athlete' })
  rebuild(
    @JwtUser() user: AuthUser,
    @Param('mapAreaId', ParseIntPipe) mapAreaId: number,
  ) {
    return this.service.rebuild(user, mapAreaId);
  }

  @Delete(':mapAreaId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove an area, from the watch too' })
  @ApiResponse({ status: 204, description: 'Removed' })
  @ApiResponse({ status: 404, description: 'No such area of this athlete' })
  remove(
    @JwtUser() user: AuthUser,
    @Param('mapAreaId', ParseIntPipe) mapAreaId: number,
  ) {
    return this.service.remove(user, mapAreaId);
  }

  @Get(':mapAreaId/file/:part')
  @ApiOperation({
    summary: 'A file of an area, for the watch',
    description:
      '`map` (vector tiles) or `height` (Terrarium pictures), a PMTiles package. Answers range requests, so a download that broke off goes on.',
  })
  @ApiResponse({ status: 200, description: 'The file' })
  @ApiResponse({ status: 206, description: 'The range asked for' })
  @ApiResponse({ status: 404, description: 'No such area, or not ready' })
  @ApiResponse({ status: 409, description: 'MAP_CHANGED: cut anew' })
  @ApiResponse({ status: 416, description: 'The range lies outside' })
  async file(
    @JwtUser() user: AuthUser,
    @Param('mapAreaId', ParseIntPipe) mapAreaId: number,
    @Param('part', new ZodValidationPipe(z.enum(['map', 'height'])))
    part: MapAreaPart,
    @Query('version') version: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const file = await this.service.file(user, mapAreaId, part, version);
    const tag = `"${mapAreaId}-${part}-${file.version}"`;
    const wanted = req.headers['if-range'];
    const range =
      !wanted || wanted === tag
        ? byteRange(req.headers.range, file.bytes)
        : null;
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('ETag', tag);
    if (range === 'outside') {
      res.setHeader('Content-Range', `bytes */${file.bytes}`);
      res.status(416).end();
      return;
    }
    const { from, to } = range ?? { from: 0, to: file.bytes - 1 };
    if (range) {
      res.status(206);
      res.setHeader('Content-Range', `bytes ${from}-${to}/${file.bytes}`);
    }
    res.setHeader('Content-Length', to - from + 1);
    try {
      await pipeline(Readable.from(file.read(from, to)), res);
    } catch {
      // Cut off: the watch sees that bytes are missing and goes on from there
      res.destroy();
    }
  }
}
