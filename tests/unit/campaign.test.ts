import { describe, expect, it } from 'vitest';
import {
  CAMPAIGN_EDGES,
  CAMPAIGN_PROVINCES,
} from '../../src/content/campaign';
import {
  advanceCampaignTurn,
  createCampaignState,
  getAvailableCampaignMoves,
  moveCampaignArmy,
  resolveCampaignBattle,
  selectCampaignArmy,
} from '../../src/game/campaign';

describe('campaign setup', () => {
  it('preserves the 35 legacy provinces and their historical ownership', () => {
    expect(CAMPAIGN_PROVINCES).toHaveLength(35);
    expect(CAMPAIGN_PROVINCES[0]).toMatchObject({
      id: 'wars',
      name: 'Warszawa',
      initialOwner: 'poland',
    });
    expect(CAMPAIGN_PROVINCES.at(-1)).toMatchObject({
      id: 'edyn',
      name: 'Edynburg',
      initialOwner: 'barbarian',
    });

    const owners = CAMPAIGN_PROVINCES.reduce<Record<string, number>>(
      (counts, province) => {
        counts[province.initialOwner] =
          (counts[province.initialOwner] ?? 0) + 1;
        return counts;
      },
      {},
    );
    expect(owners).toEqual({
      poland: 5,
      france: 5,
      spain: 5,
      ottoman: 5,
      barbarian: 15,
    });
    expect(
      CAMPAIGN_PROVINCES.find((province) => province.id === 'wars')?.terrain,
    ).toBe('river');
    expect(CAMPAIGN_EDGES).toContainEqual(['wars', 'krak']);
    expect(CAMPAIGN_EDGES).toContainEqual(['wars', 'wiln']);
  });

  it('creates a historical campaign with the legacy defaults', () => {
    const state = createCampaignState(42);

    expect(state.playerFactionId).toBe('poland');
    expect(state.year).toBe(1650);
    expect(state.season).toBe('spring');
    expect(state.difficulty).toBe('normal');
    expect(state.ownership.wars).toBe('poland');
    expect(state.armies.poland).toEqual([
      expect.objectContaining({
        id: 'poland-1',
        provinceId: 'wars',
        leaderIndex: 0,
        deckSize: 20,
      }),
    ]);
  });

  it('uses the seed for randomized campaign ownership and deployment', () => {
    const options = { startMode: 'random' as const };
    const first = createCampaignState(405, options);
    const replay = createCampaignState(405, options);

    expect(replay).toEqual(first);
    for (const faction of ['poland', 'france', 'spain', 'ottoman']) {
      expect(
        Object.values(first.ownership).filter((owner) => owner === faction),
      ).toHaveLength(5);
    }
    expect(first.armies.barbarian).toHaveLength(3);
  });

  it('moves armies along legacy routes and resolves a province conquest', () => {
    const campaign = createCampaignState(914);
    const army = campaign.armies.poland[0];
    if (!army) throw new Error('Expected the Polish starting army');

    const march = moveCampaignArmy(campaign, army.id, 'krak');
    expect(march.type).toBe('moved');
    if (march.type !== 'moved') throw new Error('Expected a friendly march');
    expect(march.state.armies.poland[0]?.provinceId).toBe('krak');
    expect(march.state.armies.poland[0]?.movedThisTurn).toBe(true);

    const nextTurn = advanceCampaignTurn(march.state);
    const attack = moveCampaignArmy(nextTurn, army.id, 'wied');
    expect(attack.type).toBe('battle');
    if (attack.type !== 'battle') throw new Error('Expected a hostile battle');
    expect(attack.battle).toMatchObject({
      attackerFactionId: 'poland',
      defenderFactionId: 'barbarian',
      fromProvinceId: 'krak',
      targetProvinceId: 'wied',
      terrainId: 'fortress',
      attackerDeckSize: 20,
      defenderDeckSize: 20,
    });

    const conquered = resolveCampaignBattle(attack.state, attack.battle, 'attacker');

    expect(conquered.ownership.wied).toBe('poland');
    expect(conquered.armies.poland[0]?.provinceId).toBe('wied');
    expect(conquered.conquests.poland).toBe(1);
  });

  it('exposes legal routes from the selected army and advances the season', () => {
    const campaign = createCampaignState(915);
    const army = campaign.armies.poland[0];
    if (!army) throw new Error('Expected the Polish starting army');

    const selected = selectCampaignArmy(campaign, army.id);

    expect(selected.selectedArmyId).toBe(army.id);
    expect(getAvailableCampaignMoves(selected)).toContain('krak');
    expect(getAvailableCampaignMoves(selected)).not.toContain('stam');

    const moved = moveCampaignArmy(selected, army.id, 'krak');
    if (moved.type !== 'moved') throw new Error('Expected a friendly march');
    const nextYear = advanceCampaignTurn(moved.state);

    expect(nextYear.year).toBe(1651);
    expect(nextYear.season).toBe('summer');
    expect(nextYear.armies.poland[0]?.movedThisTurn).toBe(false);
  });

  it('rejects disconnected routes and a second move in the same year', () => {
    const campaign = createCampaignState(916);
    const army = campaign.armies.poland[0];
    if (!army) throw new Error('Expected the Polish starting army');

    expect(() => moveCampaignArmy(campaign, army.id, 'lond')).toThrow(
      'Campaign provinces are not connected',
    );

    const march = moveCampaignArmy(campaign, army.id, 'krak');
    if (march.type !== 'moved') throw new Error('Expected a friendly march');
    expect(() => moveCampaignArmy(march.state, army.id, 'wied')).toThrow(
      'Campaign army has already moved this year',
    );
  });
});
