import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';

import {
  MapBounds,
  MapTileKey,
  ROUTE_TERRAIN_REACH,
  RouteDto,
  RouteTerrainDto,
  mapBoundsOverlap,
} from '@openathlete/shared';

import { AuthUser } from 'src/modules/auth/decorators/user.decorator';

import { PmtilesEntry, pmtilesId } from '../../helpers/pmtiles';
import {
  HeightGrid,
  readHeightPicture,
  steepestAround,
} from '../../helpers/terrain';
import { RouteService } from '../route.service';
import { MapPackageError, MapPackageService } from './map-package.service';

/** Of the height packages, about 13 m from pixel to pixel in the Alps */
const ZOOM = 12;
const TILES = 2 ** ZOOM;
/** Some 200 km of route: each is read into about 1 MB */
const MAX_TILES = 40;
const AT_ONCE = 4;
const MAX_KEPT = 50;
const EARTH_METRES = 40_075_016.7;

/** How steep the ground is along a route, from the height packages */
@Injectable()
export class RouteTerrainService {
  private readonly logger = new Logger(RouteTerrainService.name);
  private readonly kept = new Map<string, RouteTerrainDto>();

  constructor(
    private readonly routes: RouteService,
    private readonly packages: MapPackageService,
  ) {}

  async forRoute(user: AuthUser, routeId: number): Promise<RouteTerrainDto> {
    const route = await this.routes.get(user, routeId);
    // Another line has another time
    const key = `${routeId} ${route.updatedAt}`;
    const kept = this.kept.get(key);
    if (kept) return kept;
    try {
      const terrain = { steepness: await this.steepness(route.profile) };
      this.kept.set(key, terrain);
      if (this.kept.size > MAX_KEPT)
        this.kept.delete(this.kept.keys().next().value!);
      return terrain;
    } catch (error) {
      if (!(error instanceof MapPackageError)) throw error;
      this.logger.warn(`Terrain of a route: ${error.message}`);
      throw new ServiceUnavailableException('TERRAIN_UNAVAILABLE');
    }
  }

  private async steepness({
    latlng,
  }: RouteDto['profile']): Promise<(number | null)[]> {
    const places = latlng.map(([latitude, longitude]) => {
      const sine = Math.sin((latitude * Math.PI) / 180);
      return {
        x: ((longitude + 180) / 360) * TILES,
        y: (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * TILES,
        /** Of one tile */
        metres: (EARTH_METRES * Math.cos((latitude * Math.PI) / 180)) / TILES,
      };
    });
    const wanted = new Map<string, MapTileKey>();
    for (const { x, y, metres } of places) {
      // A little further than the circle: a slope needs the heights beside it
      const reach = (ROUTE_TERRAIN_REACH + 40) / metres;
      for (const column of new Set([x - reach, x + reach].map(Math.floor)))
        for (const row of new Set([y - reach, y + reach].map(Math.floor)))
          wanted.set(`${column} ${row}`, { z: ZOOM, x: column, y: row });
      if (wanted.size > MAX_TILES)
        throw new UnprocessableEntityException('TERRAIN_TOO_LONG');
    }
    const grids = await this.grids(wanted, bounds(latlng));
    const side = grids.values().next().value?.side;
    if (!side) return places.map(() => null);

    // The one before is nearly always the next one too
    let column = NaN;
    let row = NaN;
    let grid: HeightGrid | undefined;
    const height = (x: number, y: number) => {
      const [tileX, tileY] = [Math.floor(x / side), Math.floor(y / side)];
      if (tileX !== column || tileY !== row) {
        [column, row] = [tileX, tileY];
        grid = grids.get(`${tileX} ${tileY}`);
      }
      return grid
        ? grid.heights[(y - tileY * side) * side + x - tileX * side]
        : NaN;
    };
    return places.map(({ x, y, metres }) => {
      const steepest = steepestAround(
        height,
        { x: x * side, y: y * side },
        metres / side,
        ROUTE_TERRAIN_REACH,
      );
      return steepest === null ? null : Math.round(steepest * 10) / 10;
    });
  }

  private async grids(
    wanted: ReadonlyMap<string, MapTileKey>,
    bbox: MapBounds,
  ): Promise<Map<string, HeightGrid>> {
    const grids = new Map<string, HeightGrid>();
    const index = await this.packages.index();
    for (const entry of MapPackageService.regions(index)) {
      const missing = [...wanted].filter(([name]) => !grids.has(name));
      if (!missing.length) break;
      if (!mapBoundsOverlap(entry.bbox, bbox)) continue;
      const file = await this.packages.open(entry, 'height');
      const names = new Map(
        missing.map(([name, key]) => [pmtilesId(key), name]),
      );
      const found = await file.find(missing.map(([, key]) => key));
      const read = async (tile: PmtilesEntry) => {
        const picture = await file.tiles(tile.offset, tile.length);
        try {
          grids.set(names.get(tile.id)!, readHeightPicture(picture));
        } catch (error) {
          throw new MapPackageError(`${entry.height.file}: ${String(error)}`);
        }
      };
      for (let i = 0; i < found.length; i += AT_ONCE)
        await Promise.all(found.slice(i, i + AT_ONCE).map(read));
    }
    return grids;
  }
}

function bounds(latlng: [number, number][]): MapBounds {
  const box: MapBounds = [180, 90, -180, -90];
  for (const [latitude, longitude] of latlng) {
    box[0] = Math.min(box[0], longitude);
    box[1] = Math.min(box[1], latitude);
    box[2] = Math.max(box[2], longitude);
    box[3] = Math.max(box[3], latitude);
  }
  return box;
}
