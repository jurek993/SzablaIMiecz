import { z } from 'zod';
import {
  CampaignStateSchema,
  type CampaignState,
} from '../game/campaign';

export const CAMPAIGN_SAVE_KEY = 'szabla-i-muszkiet.campaign';

const CampaignSaveV1Schema = z
  .object({
    version: z.literal(1),
    savedAt: z.number().int().nonnegative(),
    campaign: CampaignStateSchema,
  })
  .strict();

export type CampaignSaveV1 = z.infer<typeof CampaignSaveV1Schema>;

export interface CampaignStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function parseCampaignSave(serialized: string): CampaignSaveV1 {
  const parsed: unknown = JSON.parse(serialized);
  const versionHeader = z
    .object({ version: z.number().int() })
    .passthrough()
    .parse(parsed);
  if (versionHeader.version !== 1) {
    throw new RangeError(
      `Unsupported campaign save version: ${versionHeader.version}`,
    );
  }
  return CampaignSaveV1Schema.parse(parsed);
}

export function saveCampaign(
  storage: CampaignStorage,
  campaign: CampaignState,
  savedAt = Date.now(),
): void {
  const save = CampaignSaveV1Schema.parse({
    version: 1,
    savedAt,
    campaign,
  });
  storage.setItem(CAMPAIGN_SAVE_KEY, JSON.stringify(save));
}

export function loadCampaign(
  storage: CampaignStorage,
): CampaignState | null {
  const serialized = storage.getItem(CAMPAIGN_SAVE_KEY);
  if (serialized === null) return null;
  return parseCampaignSave(serialized).campaign;
}
