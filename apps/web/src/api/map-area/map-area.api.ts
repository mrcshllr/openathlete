import client, { routes } from '@/utils/axios';

import {
  CreateMapAreaDto,
  MapAreaDto,
  MapAreaListDto,
  MapCoverageDto,
  MapPlaceDto,
  UpdateMapAreaDto,
  WatchMapKind,
  WatchMapSettingsDto,
} from '@openathlete/shared';

/** The vector maps for the watch */
export class MapAreaAPI {
  static async list(): Promise<MapAreaListDto> {
    const res = await client.get<MapAreaListDto>(routes.mapArea.list);
    return res.data;
  }

  static async create(body: CreateMapAreaDto): Promise<MapAreaDto> {
    const res = await client.post<MapAreaDto>(routes.mapArea.list, body);
    return res.data;
  }

  static async update(
    mapAreaId: number,
    body: UpdateMapAreaDto,
  ): Promise<MapAreaDto> {
    const res = await client.patch<MapAreaDto>(
      routes.mapArea.area(mapAreaId),
      body,
    );
    return res.data;
  }

  /** The same area from the current map data */
  static async rebuild(mapAreaId: number): Promise<MapAreaDto> {
    const res = await client.post<MapAreaDto>(
      routes.mapArea.rebuild(mapAreaId),
    );
    return res.data;
  }

  static async remove(mapAreaId: number): Promise<void> {
    await client.delete(routes.mapArea.area(mapAreaId));
  }

  static async coverage(): Promise<MapCoverageDto> {
    const res = await client.get<MapCoverageDto>(routes.mapArea.coverage);
    return res.data;
  }

  static async places(q: string, lang: string): Promise<MapPlaceDto[]> {
    const res = await client.get<MapPlaceDto[]>(routes.mapArea.places, {
      params: { q, lang },
    });
    return res.data;
  }

  static async saveKind(kind: WatchMapKind): Promise<WatchMapSettingsDto> {
    const res = await client.put<WatchMapSettingsDto>(routes.mapArea.settings, {
      kind,
    });
    return res.data;
  }
}
