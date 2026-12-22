import { describe, expect, it } from 'vitest';
import { createCampaignState } from '../../src/game/campaign';
import {
  CAMPAIGN_SAVE_KEY,
  loadCampaign,
  loadBattleState,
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
      version: 6,
      savedAt: 1_700_000_000_000,
    });
  });

  it('preserves reduced army deck size so battle losses survive reload', () => {
    const storage = new MemoryStorage();
    const campaign = createCampaignState(109);
    const army = campaign.armies.poland[0];
    if (!army) throw new Error('Expected the Polish starting army');
    const reduced = {
      ...campaign,
      lastBattleReport: {
        winner: 'france' as const,
        losses: [
          {
            factionId: 'poland' as const,
            armyId: army.id,
            cardsLost: 2,
            deckSize: army.deckSize - 1,
            retreatProvinceId: army.provinceId,
          },
        ],
      },
      armies: {
        ...campaign.armies,
        poland: [{ ...army, deckSize: army.deckSize - 1 }],
      },
    };

    saveCampaign(storage, reduced);

    expect(loadCampaign(storage)?.armies.poland[0]?.deckSize).toBe(
      army.deckSize - 1,
    );
    expect(loadCampaign(storage)?.lastBattleReport?.losses[0]?.cardsLost).toBe(2);
  });


  it('migrates an old battle snapshot with missing powder, charges and round shot flags', async () => {
    const { createBattleState } = await import('../../src/game/battle');
    const { CARD_DEFINITIONS } = await import('../../src/content/cards');
    const cannon = CARD_DEFINITIONS.find((card) => card.id === 'hist_nt_dziala_szw');
    if (!cannon) throw new Error('Expected Swedish artillery');
    const state = createBattleState({ seed: 1, terrainId: 'plain', player: { factionId: 'poland', leaderId: 'pl_l1' }, ai: { factionId: 'france', leaderId: 'fr_l1' } });
    const legacy = { ...state, sides: { ...state.sides, player: { ...state.sides.player, powder: undefined, artilleryShotUsedRound: undefined, board: { ...state.sides.player.board, siege: [{ uid: 'old-cannon', definitionId: cannon.id, damage: 0, bonus: 0 }] } } } };
    const storage = new MemoryStorage();
    storage.setItem('szabla-i-muszkiet.battle', JSON.stringify(legacy));
    const restored = loadBattleState(storage);
    expect(restored?.sides.player).toMatchObject({ powder: 1, artilleryShotUsedRound: false });
    expect(restored?.sides.player.board.siege[0]?.charges).toBe(cannon.charges);
  });

  it('returns null when no campaign has been saved', () => {
    expect(loadCampaign(new MemoryStorage())).toBeNull();
  });

  it('rejects malformed, unsupported, or invalid saves', () => {
    expect(() => parseCampaignSave('{')).toThrow();
    expect(() => parseCampaignSave('{"version":7}')).toThrow(
      /unsupported campaign save version/i,
    );
    expect(() =>
      parseCampaignSave(
        JSON.stringify({ version: 1, savedAt: 1, campaign: {} }),
      ),
    ).toThrow();
  });

  it('migrates version 1 saves with siege and historical defaults', () => {
    const {
      sieges,
      garrisonDeck,
      historicalUnlocks,
      historicalSwaps,
      pendingReward,
      ...legacyCampaign
    } =
      createCampaignState(106);
    expect(sieges).toEqual([]);
    expect(garrisonDeck).toEqual({});
    expect(historicalUnlocks).toEqual({
      faction: ['hist_pl_lisowczycy', 'hist_pl_wybraniecka'],
      neutral: ['hist_nt_kozacy_zap', 'hist_nt_dzik'],
    });
    expect(pendingReward).toBeNull();
    expect(historicalSwaps).toEqual({ faction: [], neutral: [] });

    const migrated = parseCampaignSave(
      JSON.stringify({
        version: 1,
        savedAt: 1_700_000_000_001,
        campaign: legacyCampaign,
      }),
    );

    expect(migrated.version).toBe(6);
    expect(migrated.campaign.sieges).toEqual([]);
    expect(migrated.campaign.garrisonDeck).toEqual({});
    expect(migrated.campaign.historicalUnlocks).toEqual(historicalUnlocks);
    expect(migrated.campaign.historicalSwaps).toEqual({
      faction: [],
      neutral: [],
    });
    expect(migrated.campaign.pendingReward).toBeNull();
  });

  it('migrates version 2 saves with historical unlock defaults', () => {
    const {
      historicalUnlocks,
      historicalSwaps,
      pendingReward,
      ...legacyCampaign
    } =
      createCampaignState(107);
    const migrated = parseCampaignSave(
      JSON.stringify({
        version: 2,
        savedAt: 1_700_000_000_002,
        campaign: legacyCampaign,
      }),
    );

    expect(migrated.version).toBe(6);
    expect(migrated.campaign.historicalUnlocks).toEqual(historicalUnlocks);
    expect(migrated.campaign.historicalSwaps).toEqual({
      faction: [],
      neutral: [],
    });
    expect(historicalSwaps).toEqual({ faction: [], neutral: [] });
    expect(pendingReward).toBeNull();
    expect(migrated.campaign.pendingReward).toBeNull();
  });

  it('migrates version 3 saves to the battle report save format', () => {
    const campaign = createCampaignState(110);
    const { lastBattleReport, ...legacyCampaign } = campaign;
    expect(lastBattleReport).toBeNull();

    const migrated = parseCampaignSave(
      JSON.stringify({
        version: 3,
        savedAt: 1_700_000_000_004,
        campaign: legacyCampaign,
      }),
    );

    expect(migrated.version).toBe(6);
    expect(migrated.campaign.lastBattleReport).toBeNull();
  });

  it('preserves historical progression fields if present in a legacy payload', () => {
    const campaign = createCampaignState(108);
    const historicalUnlocks = {
      faction: [...campaign.historicalUnlocks.faction, 'hist_pl_tabor'],
      neutral: campaign.historicalUnlocks.neutral,
    };
    const historicalSwaps = {
      faction: ['hist_pl_lisowczycy'],
      neutral: ['hist_nt_dzik'],
    };
    const pendingReward = {
      provinceId: 'krak',
      cardIds: ['hist_pl_kordecki'],
    };

    const migrated = parseCampaignSave(
      JSON.stringify({
      version: 2,
        savedAt: 1_700_000_000_003,
        campaign: {
          ...campaign,
          historicalUnlocks,
          historicalSwaps,
          pendingReward,
        },
      }),
    );

    expect(migrated.campaign.historicalUnlocks).toEqual(historicalUnlocks);
    expect(migrated.campaign.historicalSwaps).toEqual(historicalSwaps);
    expect(migrated.campaign.pendingReward).toEqual(pendingReward);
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
