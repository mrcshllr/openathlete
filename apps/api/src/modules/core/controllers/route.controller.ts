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
  Query,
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
  BuildRouteMapDto,
  RouteLegQuery,
  RoutePlannerDto,
  SavePlannedRouteDto,
  UpdateRouteDto,
  buildRouteMapDtoSchema,
  routeLegQuerySchema,
  savePlannedRouteDtoSchema,
  updateRouteDtoSchema,
} from '@openathlete/shared';

import { AuthUser, JwtUser } from '../../auth/decorators/user.decorator';
import { UserTypeGuard } from '../../auth/guards/user-type.guard';
import { RouteTerrainService } from '../services/map-area/route-terrain.service';
import { CourseFile, MAX_COURSE_BYTES } from '../services/race-course.service';
import { RouteService } from '../services/route.service';
import { RoutingService } from '../services/routing.service';

@ApiTags('Routes')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), UserTypeGuard)
@Controller('route')
export class RouteController {
  constructor(
    private readonly service: RouteService,
    private readonly routing: RoutingService,
    private readonly terrain: RouteTerrainService,
  ) {}

  @Get()
  @ApiOperation({
    summary: "The athlete's routes",
    description:
      'Name, length, climb, waypoints and offline map of each route, the latest first. Without the line of the route, which each has on its own address.',
  })
  @ApiResponse({ status: 200, description: 'The routes' })
  @ApiResponse({ status: 403, description: 'The user is not an athlete' })
  list(@JwtUser() user: AuthUser) {
    return this.service.list(user);
  }

  @Post()
  @ApiOperation({
    summary: 'Import a route from a GPX file',
    description:
      'Multipart `file`: a GPX track or route with altitude, up to 20 MB and 500 km. The waypoints the file names along the track become those of the route.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiResponse({ status: 201, description: 'The route' })
  @ApiResponse({ status: 400, description: 'GPX_INVALID or GPX_NO_ALTITUDE' })
  @ApiResponse({ status: 409, description: 'ROUTE_LIMIT: too many routes' })
  @ApiResponse({ status: 413, description: 'GPX_LIMIT: too large or too long' })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_COURSE_BYTES, files: 1, fields: 0, parts: 1 },
    }),
  )
  create(
    @JwtUser() user: AuthUser,
    @UploadedFile() file: (CourseFile & { originalname?: string }) | undefined,
  ) {
    // Multer reads the name as latin1, browsers send it as UTF-8
    const fileName =
      file?.originalname &&
      Buffer.from(file.originalname, 'latin1')
        .toString('utf8')
        .replace(/\.gpx$/i, '');
    return this.service.create(user, file, fileName);
  }

  @Get('planner')
  @ApiOperation({
    summary: 'Whether routes can be planned here',
    description: 'They can when the instance has a BRouter (BROUTER_URL).',
  })
  @ApiResponse({ status: 200, description: '`available`' })
  planner(): RoutePlannerDto {
    return { available: this.routing.available };
  }

  @Post('leg')
  @HttpCode(200)
  @ApiOperation({
    summary: 'The way between two points',
    description:
      'Along the paths and roads that suit the profile, or straight. Nothing is stored. `line` holds [latitude, longitude, altitude]; the altitude is null where it is not known.',
  })
  @ApiResponse({ status: 200, description: 'The line' })
  @ApiResponse({
    status: 422,
    description:
      'ROUTING_NO_PATH, ROUTING_TOO_FAR, or ROUTING_NO_DATA: the instance has no path data there',
  })
  @ApiResponse({
    status: 503,
    description:
      'ROUTING_OFF: no planner on this instance; ROUTING_UNAVAILABLE: BRouter does not answer',
  })
  leg(@Body(new ZodValidationPipe(routeLegQuerySchema)) body: RouteLegQuery) {
    return this.routing.leg(body);
  }

  @Post('plan')
  @ApiOperation({
    summary: 'Save a planned route',
    description:
      'The points set on the map, each with its place in the line that joins them. Points with a `waypoint` become waypoints of the route.',
  })
  @ApiResponse({ status: 201, description: 'The route' })
  @ApiResponse({
    status: 400,
    description:
      'Invalid body, ROUTE_TOO_SHORT, ROUTE_TOO_LONG or ROUTE_NO_ALTITUDE',
  })
  @ApiResponse({ status: 409, description: 'ROUTE_LIMIT: too many routes' })
  createPlanned(
    @JwtUser() user: AuthUser,
    @Body(new ZodValidationPipe(savePlannedRouteDtoSchema))
    body: SavePlannedRouteDto,
  ) {
    return this.service.createPlanned(user, body);
  }

  @Put(':routeId/plan')
  @ApiOperation({
    summary: 'Draw a route anew',
    description:
      'Replaces its line, name and waypoints. Its offline map is built again with the same width and detail; it is removed when it would become too large.',
  })
  @ApiResponse({ status: 200, description: 'The route' })
  @ApiResponse({
    status: 400,
    description:
      'Invalid body, ROUTE_TOO_SHORT, ROUTE_TOO_LONG or ROUTE_NO_ALTITUDE',
  })
  @ApiResponse({ status: 404, description: 'No such route of this athlete' })
  updatePlanned(
    @JwtUser() user: AuthUser,
    @Param('routeId', ParseIntPipe) routeId: number,
    @Body(new ZodValidationPipe(savePlannedRouteDtoSchema))
    body: SavePlannedRouteDto,
  ) {
    return this.service.updatePlanned(user, routeId, body);
  }

  @Get(':routeId')
  @ApiOperation({ summary: 'A route with its line and its altitudes' })
  @ApiResponse({ status: 200, description: 'The route' })
  @ApiResponse({ status: 404, description: 'No such route of this athlete' })
  get(
    @JwtUser() user: AuthUser,
    @Param('routeId', ParseIntPipe) routeId: number,
  ) {
    return this.service.get(user, routeId);
  }

  @Get(':routeId/watch')
  @ApiOperation({
    summary: 'A route as a watch follows it',
    description:
      "The route with, at each sample, the metres climbed and descended so far and the seconds in motion expected at the athlete's own speed on each slope. The remaining climb and time to any point are the differences.",
  })
  @ApiResponse({ status: 200, description: 'The route' })
  @ApiResponse({ status: 404, description: 'No such route of this athlete' })
  forWatch(
    @JwtUser() user: AuthUser,
    @Param('routeId', ParseIntPipe) routeId: number,
  ) {
    return this.service.forWatch(user, routeId);
  }

  @Get(':routeId/terrain')
  @ApiOperation({
    summary: 'How steep the ground is along a route',
    description:
      'Degrees of the steepest place within 30 m of each sample, from height data with a value about every 13 m; null where there is none. It replaces neither the avalanche bulletin nor the judgement on site.',
  })
  @ApiResponse({ status: 200, description: 'The steepness at each sample' })
  @ApiResponse({ status: 404, description: 'No such route of this athlete' })
  @ApiResponse({ status: 422, description: 'TERRAIN_TOO_LONG' })
  @ApiResponse({
    status: 503,
    description: 'TERRAIN_UNAVAILABLE: the height data cannot be read',
  })
  checkTerrain(
    @JwtUser() user: AuthUser,
    @Param('routeId', ParseIntPipe) routeId: number,
  ) {
    return this.terrain.forRoute(user, routeId);
  }

  @Patch(':routeId')
  @ApiOperation({
    summary: 'Rename a route or change its waypoints',
    description: 'Waypoints replace the whole list.',
  })
  @ApiResponse({ status: 200, description: 'The route' })
  @ApiResponse({
    status: 400,
    description: 'Invalid body, or WAYPOINT_OFF_COURSE',
  })
  @ApiResponse({ status: 404, description: 'No such route of this athlete' })
  update(
    @JwtUser() user: AuthUser,
    @Param('routeId', ParseIntPipe) routeId: number,
    @Body(new ZodValidationPipe(updateRouteDtoSchema)) body: UpdateRouteDto,
  ) {
    return this.service.update(user, routeId, body);
  }

  @Delete(':routeId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a route and its offline map' })
  @ApiResponse({ status: 204, description: 'Removed' })
  @ApiResponse({ status: 404, description: 'No such route of this athlete' })
  remove(
    @JwtUser() user: AuthUser,
    @Param('routeId', ParseIntPipe) routeId: number,
  ) {
    return this.service.remove(user, routeId);
  }

  @Put(':routeId/map')
  @ApiOperation({
    summary: 'Build the offline map of a route',
    description:
      'A strip of map along the route from the official maps of Bavaria and Austria, built in the background; `map` of the route tells how far it is. It replaces the map the route had.',
  })
  @ApiResponse({ status: 200, description: 'The map, being built' })
  @ApiResponse({ status: 400, description: 'Invalid body, or MAP_TOO_LARGE' })
  @ApiResponse({ status: 404, description: 'No such route of this athlete' })
  buildMap(
    @JwtUser() user: AuthUser,
    @Param('routeId', ParseIntPipe) routeId: number,
    @Body(new ZodValidationPipe(buildRouteMapDtoSchema)) body: BuildRouteMapDto,
  ) {
    return this.service.buildMap(user, routeId, body);
  }

  @Get(':routeId/map/tiles')
  @ApiOperation({
    summary: 'A part of the offline map, for the watch',
    description:
      'About 2 MB of tiles from the one numbered `from` on. Binary, big-endian: the number to ask for next (u32, 0 at the end), then for each picture its zoom (u8), column (u32), row (u32), layer (u8, the higher one on top), length (u32) and PNG.',
  })
  @ApiResponse({ status: 200, description: 'The tiles' })
  @ApiResponse({ status: 404, description: 'No such route, or no ready map' })
  @ApiResponse({ status: 409, description: 'MAP_CHANGED: start again' })
  async tiles(
    @JwtUser() user: AuthUser,
    @Param('routeId', ParseIntPipe) routeId: number,
    @Query('version') version: string,
    @Query('from', ParseIntPipe) from: number,
    @Res() res: Response,
  ) {
    const chunk = await this.service.mapChunk(
      user,
      routeId,
      version,
      Math.max(0, from),
    );
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(chunk);
  }

  @Delete(':routeId/map')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove the offline map of a route' })
  @ApiResponse({ status: 204, description: 'Removed, or there was none' })
  @ApiResponse({ status: 404, description: 'No such route of this athlete' })
  removeMap(
    @JwtUser() user: AuthUser,
    @Param('routeId', ParseIntPipe) routeId: number,
  ) {
    return this.service.removeMap(user, routeId);
  }
}
