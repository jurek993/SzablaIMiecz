import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  CAMPAIGN_SPECIAL_CARDS,
  createCampaignState,
  resolveCampaignBattle,
} from '../../src/game/campaign';

describe('campaign special cards and capitals', () => {
  it('has one campaign-only card per playable nation', () => {
    const campaignCards = CARD_DEFINITIONS.filter(
      (card) => card.source === 'campaign',
    );
    expect(campaignCards).toHaveLength(4);
    expect(Object.values(CAMPAIGN_SPECIAL_CARDS).sort()).toEqual(
      campaignCards.map((card) => card.id).sort(),
    );
  });

  it('conquering a capital grants the special card and moves the capital', () => {
    const base = createCampaignState(777);
    const army = base.armies.poland[0];
    if (!army) throw new Error('Expected Polish army');
    const state = {
      ...base,
      ownershipSince: { ...base.ownershipSince, lyon: 1650, bord: 1655, mars: 1658, stra: 1660 },
      armies: {
        ...base.armies,
        poland: [{ ...army, provinceId: 'stra' }],
      },
    };
    const battle = {
      attackerFactionId: 'poland',
      defenderFactionId: 'france',
      attackerArmyId: army.id,
      fromProvinceId: 'stra',
      targetProvinceId: 'pary',
      terrainId: 'river',
      attackerLeaderId: 'pl_l1',
      defenderLeaderId: 'fr_l1',
      attackerDeckSize: army.deckSize,
      defenderDeckSize: 10,
      defenderHasArmy: false,
    } as const;
    const next = resolveCampaignBattle(state, battle, 'attacker');
    expect(next.ownership.pary).toBe('poland');
    expect(next.armies.poland[0]?.purchasedCards).toContain('camp_pl_zagloba');
    // Nowa stolica Francji: Lyon trzymany najdłużej (od 1650).
    expect(next.capitals.france).toBe('lyon');
    expect(next.eventLog.at(-1)?.text).toContain('Pijany Zagłoba');
  });
});
