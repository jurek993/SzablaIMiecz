import { describe, expect, it } from 'vitest';
import { createCampaignState } from '../../src/game/campaign';
import {
  CAMPAIGN_SAVE_KEY,
  loadCampaign,
  parseCampaignSave,
  saveCampaign,
} from '../../src/save/campaign-save';

class MemoryStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

describe('versioned campaign saves', () => {
  it('round-trips campaign state through storage', () => {
    const storage = new MemoryStorage();
    const campaign = createCampaignState(104);

    saveCampaign(storage, campaign, 1_700_000_000_000);

    expect(loadCampaign(storage)).toEqual(campaign);
    expect(
      JSON.parse(storage.getItem(CAMPAIGN_SAVE_KEY) ?? 'null'),
    ).toMatchObject({
      version: 2,
      savedAt: 1_700_000_000_000,
    });
  });

  it('returns null when no campaign has been saved', () => {
    expect(loadCampaign(new MemoryStorage())).toBeNull();
  });

  it('rejects malformed, unsupported, or invalid saves', () => {
    expect(() => parseCampaignSave('{')).toThrow();
    expect(() => parseCampaignSave('{"version":3}')).toThrow(
      /unsupported campaign save version/i,
    );
    expect(() =>
      parseCampaignSave(
        JSON.stringify({ version: 1, savedAt: 1, campaign: {} }),
      ),
    ).toThrow();
  });

  it('migrates version 1 saves with siege defaults', () => {
    const { sieges, garrisonDeck, ...legacyCampaign } =
      createCampaignState(106);
    expect(sieges).toEqual([]);
    expect(garrisonDeck).toEqual({});

    const migrated = parseCampaignSave(
      JSON.stringify({
        version: 1,
        savedAt: 1_700_000_000_001,
        campaign: legacyCampaign,
      }),
    );

    expect(migrated.version).toBe(2);
    expect(migrated.campaign.sieges).toEqual([]);
    expect(migrated.campaign.garrisonDeck).toEqual({});
  });

  it('surfaces storage write errors instead of hiding them', () => {
    const storage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('Storage quota exceeded');
      },
    };

    expect(() => saveCampaign(storage, createCampaignState(105))).toThrow(
      'Storage quota exceeded',
    );
  });
});
