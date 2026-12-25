import client, { routes } from '@/utils/axios';

import {
  WatchSettingsResponse,
  WatchSport,
  WatchSportSettings,
  WatchSportSettingsEntry,
} from '@openathlete/shared';

export class WatchAPI {
  static async getSettings(): Promise<WatchSettingsResponse> {
    const res = await client.get(routes.watch.getSettings);
    return res.data;
  }

  /** Answers with the settings that stand, should the watch have newer ones */
  static async saveSettings({
    sport,
    settings,
  }: {
    sport: WatchSport;
    settings: WatchSportSettings;
  }): Promise<WatchSportSettingsEntry> {
    const res = await client.put(routes.watch.saveSettings(sport), {
      settings,
    });
    return res.data;
  }
}
