import client, { routes } from '@/utils/axios';

import {
  SaveWatchPresetDto,
  WatchPreset,
  WatchPresetsResponse,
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

  static async getPresets(): Promise<WatchPresetsResponse> {
    const res = await client.get(routes.watch.presets);
    return res.data;
  }

  static async createPreset(body: SaveWatchPresetDto): Promise<WatchPreset> {
    const res = await client.post(routes.watch.presets, body);
    return res.data;
  }

  static async renamePreset({
    id,
    name,
  }: {
    id: number;
    name: string;
  }): Promise<WatchPreset> {
    const res = await client.patch(routes.watch.preset(id), { name });
    return res.data;
  }

  static async deletePreset(id: number): Promise<void> {
    await client.delete(routes.watch.preset(id));
  }
}
