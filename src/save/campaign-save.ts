import { z } from 'zod';
import {
  createStarterHistoricalUnlocks,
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
const CampaignSaveV2Schema = z
  .object({
    version: z.literal(2),
    savedAt: z.number().int().nonnegative(),
    campaign: CampaignStateSchema,
  })
  .strict();
const CampaignSaveV3Schema = z
  .object({
    version: z.literal(3),
    savedAt: z.number().int().nonnegative(),
    campaign: CampaignStateSchema,
  })
  .strict();
const CampaignSaveV4Schema = z
  .object({
    version: z.literal(4),
    savedAt: z.number().int().nonnegative(),
    campaign: CampaignStateSchema,
  })
  .strict();

export type CampaignSaveV1 = z.infer<typeof CampaignSaveV1Schema>;
export type CampaignSaveV2 = z.infer<typeof CampaignSaveV2Schema>;
export type CampaignSaveV3 = z.infer<typeof CampaignSaveV3Schema>;
export type CampaignSaveV4 = z.infer<typeof CampaignSaveV4Schema>;

export interface CampaignStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function migrateLegacyCampaign(
  savedAt: number,
  campaign: CampaignState,
): CampaignSaveV4 {
  const hasHistoricalUnlocks =
    campaign.historicalUnlocks.faction.length > 0 ||
    campaign.historicalUnlocks.neutral.length > 0;
  return CampaignSaveV4Schema.parse({
    version: 4,
    savedAt,
    campaign: {
      ...campaign,
      historicalUnlocks: hasHistoricalUnlocks
        ? campaign.historicalUnlocks
        : createStarterHistoricalUnlocks(campaign.playerFactionId),
      historicalSwaps: campaign.historicalSwaps,
      pendingReward: campaign.pendingReward,
      lastBattleReport: campaign.lastBattleReport,
    },
  });
}

export function parseCampaignSave(serialized: string): CampaignSaveV4 {
  const parsed: unknown = JSON.parse(serialized);
  const versionHeader = z
    .object({ version: z.number().int() })
    .passthrough()
    .parse(parsed);
  if (versionHeader.version === 1) {
    const legacy = CampaignSaveV1Schema.parse(parsed);
    return migrateLegacyCampaign(legacy.savedAt, legacy.campaign);
  }
  if (versionHeader.version === 2) {
    const legacy = CampaignSaveV2Schema.parse(parsed);
    return migrateLegacyCampaign(legacy.savedAt, legacy.campaign);
  }
  if (versionHeader.version === 3) {
    const legacy = CampaignSaveV3Schema.parse(parsed);
    return CampaignSaveV4Schema.parse({
      version: 4,
      savedAt: legacy.savedAt,
      campaign: { ...legacy.campaign, lastBattleReport: null },
    });
  }
  if (versionHeader.version === 4) {
    return CampaignSaveV4Schema.parse(parsed);
  }
  throw new RangeError(
    `Unsupported campaign save version: ${versionHeader.version}`,
  );
}

export function saveCampaign(
  storage: CampaignStorage,
  campaign: CampaignState,
  savedAt = Date.now(),
): void {
  const save = CampaignSaveV4Schema.parse({
    version: 4,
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
