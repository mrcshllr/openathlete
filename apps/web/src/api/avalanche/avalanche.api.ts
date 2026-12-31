import client, { routes } from '@/utils/axios';

import type {
  AvalancheBulletinListDto,
  AvalancheBulletinQueryInput,
} from '@openathlete/shared';

export class AvalancheAPI {
  static async list(
    params: AvalancheBulletinQueryInput,
  ): Promise<AvalancheBulletinListDto> {
    const res = await client.get<AvalancheBulletinListDto>(
      routes.avalanche.list,
      { params },
    );
    return res.data;
  }
}
