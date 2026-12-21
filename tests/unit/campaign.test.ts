import { describe, expect, it } from 'vitest';
import {
  CAMPAIGN_EDGES,
  CAMPAIGN_PROVINCES,
} from '../../src/content/campaign';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  CampaignStateSchema,
  advanceCampaignTurn,
  beginCampaignSiege,
  chooseCampaignReward,
  createCampaignState,
  getCampaignSiege,
  getAvailableCampaignMoves,
  moveCampaignArmy,
  moveCampaignArmyForFaction,
  repositionCampaignArmyForFaction,
  resolveCampaignBattle,
  selectCampaignArmy,
  setCampaignHistoricalSwaps,
  validateHistoricalSwapLimits,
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
    expect(state.historicalUnlocks).toEqual({
      faction: CARD_DEFINITIONS.filter(
        (card) => card.source === 'historical' && card.poolGroup === 'poland',
      )
        .slice(0, 2)
        .map((card) => card.id),
      neutral: ['hist_nt_kozacy_zap', 'hist_nt_dzik'],
    });

  });

  it('validates pre-battle historical card swaps against unlocks and limits', () => {
    const campaign = createCampaignState(43);
    const factionCard = campaign.historicalUnlocks.faction[0];
    const neutralCard = campaign.historicalUnlocks.neutral[0];
    if (!factionCard || !neutralCard) {
      throw new Error('Expected starter historical cards');
    }

    const updated = setCampaignHistoricalSwaps(campaign, {
      faction: [factionCard],
      neutral: [neutralCard],
    });

    expect(updated.historicalSwaps).toEqual({
      faction: [factionCard],
      neutral: [neutralCard],
    });
    expect(() =>
      setCampaignHistoricalSwaps(campaign, {
        faction: ['hist_pl_tabor'],
        neutral: [],
      }),
    ).toThrow('Historical swap is not unlocked');
    expect(() =>
      setCampaignHistoricalSwaps(campaign, {
        faction: [factionCard, factionCard],
        neutral: [],
      }),
    ).toThrow('Invalid historical swaps');
  });

  it('rejects historical swaps exceeding artillery or logistics limits consistently with CampaignStateSchema', () => {
    const base = createCampaignState(44);
    const campaign = {
      ...base,
      historicalUnlocks: {
        faction: [
          ...base.historicalUnlocks.faction,
          'hist_pl_dziala_koronne',
          'hist_pl_wozy_amunicyjne',
        ],
        neutral: [
          ...base.historicalUnlocks.neutral,
          'hist_nt_artyl_polowa',
          'hist_nt_dziala_szw',
          'hist_nt_woz_beczki_prochu',
        ],
      },
    };

    const validSwaps = {
      faction: ['hist_pl_dziala_koronne', 'hist_pl_wozy_amunicyjne'],
      neutral: ['hist_nt_artyl_polowa', 'hist_nt_woz_beczki_prochu'],
    };
    const updated = setCampaignHistoricalSwaps(campaign, validSwaps);
    expect(updated.historicalSwaps).toEqual(validSwaps);
    expect(CampaignStateSchema.safeParse(updated).success).toBe(true);

    const tooManyArtillery = {
      faction: ['hist_pl_dziala_koronne'],
      neutral: ['hist_nt_artyl_polowa', 'hist_nt_dziala_szw'],
    };
    expect(() =>
      setCampaignHistoricalSwaps(campaign, tooManyArtillery),
    ).toThrow(/at most two artillery and two logistics cards/i);
    expect(
      CampaignStateSchema.safeParse({
        ...campaign,
        historicalSwaps: tooManyArtillery,
      }).success,
    ).toBe(false);

    expect(
      validateHistoricalSwapLimits('poland', {
        faction: ['hist_pl_wozy_amunicyjne', 'hist_pl_wozy_amunicyjne'],
        neutral: [],
      }),
    ).toMatchObject({ valid: false, violation: 'logistics_faction' });
    expect(
      validateHistoricalSwapLimits('poland', {
        faction: ['hist_pl_wozy_amunicyjne'],
        neutral: ['hist_nt_woz_beczki_prochu', 'hist_nt_woz_beczki_prochu'],
      }),
    ).toMatchObject({ valid: false, violation: 'logistics_total' });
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
      defenderHasArmy: true,
    });

    const conquered = resolveCampaignBattle(attack.state, attack.battle, 'attacker');

    expect(conquered.ownership.wied).toBe('poland');
    expect(conquered.armies.poland[0]?.provinceId).toBe('wied');
    expect(conquered.conquests.poland).toBe(1);
  });

  it('marks empty enemy provinces as garrisons without commander heroes', () => {
    const campaign = createCampaignState(916);
    const army = campaign.armies.poland[0];
    if (!army) throw new Error('Expected the Polish starting army');
    const moved = moveCampaignArmy(campaign, army.id, 'krak');
    if (moved.type !== 'moved') throw new Error('Expected a friendly march');
    const withoutDefenderArmy = {
      ...moved.state,
      armies: { ...moved.state.armies, barbarian: [] },
    };
    const newYear = advanceCampaignTurn(withoutDefenderArmy);

    const attack = moveCampaignArmy(newYear, army.id, 'wied');

    expect(attack.type).toBe('battle');
    if (attack.type !== 'battle') throw new Error('Expected a garrison battle');
    expect(attack.battle.defenderHasArmy).toBe(false);
  });

  it('costs the attacker two cards on defeat and keeps the army at its minimum size', () => {
    const campaign = createCampaignState(923);
    const army = campaign.armies.poland[0];
    if (!army) throw new Error('Expected the Polish starting army');
    const state = {
      ...campaign,
      armies: {
        ...campaign.armies,
        poland: [{ ...army, deckSize: 15 }],
      },
    };
    const battle = {
      attackerFactionId: 'poland',
      defenderFactionId: 'barbarian',
      attackerArmyId: army.id,
      fromProvinceId: army.provinceId,
      targetProvinceId: 'wied',
      terrainId: 'fortress',
      attackerLeaderId: 'pl_l1',
      defenderLeaderId: 'br_l1',
      attackerDeckSize: 15,
      defenderDeckSize: 20,
      defenderHasArmy: true,
    } as const;

    const defeated = resolveCampaignBattle(state, battle, 'defender');
    expect(defeated.armies.poland[0]?.deckSize).toBe(14);
    expect(defeated.conquests.poland).toBe(campaign.conquests.poland);
    expect(defeated.lastBattleReport).toMatchObject({
      winner: 'barbarian',
      losses: [
        { factionId: 'poland', cardsLost: 2, deckSize: 14 },
        { factionId: 'barbarian', cardsLost: 1, deckSize: 19 },
      ],
    });
  });

  it('applies a card loss to the defending army after an attacker victory', () => {
    const campaign = createCampaignState(924);
    const army = campaign.armies.poland[0];
    if (!army) throw new Error('Expected the Polish starting army');
    const march = moveCampaignArmy(campaign, army.id, 'krak');
    if (march.type !== 'moved') throw new Error('Expected a friendly march');
    const nextTurn = advanceCampaignTurn(march.state);
    const attack = moveCampaignArmy(nextTurn, army.id, 'wied');
    if (attack.type !== 'battle') throw new Error('Expected a hostile battle');
    const defender = attack.state.armies.barbarian.find(
      (candidate) => candidate.provinceId === 'wied',
    );
    if (!defender) throw new Error('Expected the defending army');

    const conquered = resolveCampaignBattle(attack.state, attack.battle, 'attacker');

    const retreated = conquered.armies.barbarian.find(
      (candidate) => candidate.id === defender.id,
    );
    expect(retreated).toBeDefined();
    expect(retreated?.deckSize).toBe(defender.deckSize - 2);
    expect(
      CAMPAIGN_PROVINCES.some(
        (province) =>
          province.id === retreated?.provinceId &&
          conquered.ownership[province.id] === 'barbarian',
      ),
    ).toBe(true);
    expect(conquered.lastBattleReport).toMatchObject({
      winner: 'poland',
      losses: [
        { factionId: 'poland', cardsLost: 1 },
        { factionId: 'barbarian', cardsLost: 2, retreatProvinceId: retreated?.provinceId },
      ],
    });
  });

  it('retreats a defender to a seeded nearest province and applies the extra loss when none is adjacent', () => {
    const campaign = createCampaignState(925);
    const attacker = campaign.armies.poland[0];
    const defender = campaign.armies.barbarian.find(
      (army) => army.provinceId === 'wied',
    );
    if (!attacker || !defender) throw new Error('Expected campaign armies');
    const adjacent = CAMPAIGN_EDGES.flatMap(([left, right]) =>
      left === 'wied' ? [right] : right === 'wied' ? [left] : [],
    );
    const secondRing = new Set(
      CAMPAIGN_EDGES.flatMap(([left, right]) => {
        if (adjacent.includes(left) && right !== 'wied' && !adjacent.includes(right)) return [right];
        if (adjacent.includes(right) && left !== 'wied' && !adjacent.includes(left)) return [left];
        return [];
      }),
    );
    const destinations = [...secondRing];
    expect(destinations.length).toBeGreaterThan(1);
    const ownership = { ...campaign.ownership };
    for (const provinceId of adjacent) ownership[provinceId] = 'poland';
    for (const provinceId of destinations) ownership[provinceId] = 'barbarian';
    const state = {
      ...campaign,
      ownership,
      armies: {
        ...campaign.armies,
        poland: [{ ...attacker, provinceId: 'krak' }],
        barbarian: [{ ...defender, deckSize: 14 }],
      },
    };
    const battle = {
      attackerFactionId: 'poland',
      defenderFactionId: 'barbarian',
      attackerArmyId: attacker.id,
      fromProvinceId: 'krak',
      targetProvinceId: 'wied',
      terrainId: 'fortress',
      attackerLeaderId: 'pl_l1',
      defenderLeaderId: 'br_l1',
      attackerDeckSize: 20,
      defenderDeckSize: 14,
      defenderHasArmy: true,
    } as const;

    const first = resolveCampaignBattle(state, battle, 'attacker');
    const replay = resolveCampaignBattle(state, battle, 'attacker');
    const retreated = first.armies.barbarian.find((army) => army.id === defender.id);

    expect(replay).toEqual(first);
    expect(destinations).toContain(retreated?.provinceId);
    expect(retreated?.deckSize).toBe(12);
    expect(first.lastBattleReport?.losses).toContainEqual({
      factionId: 'barbarian',
      armyId: defender.id,
      cardsLost: 4,
      deckSize: 12,
      retreatProvinceId: retreated?.provinceId,
    });
    expect(first.rngState).not.toBe(state.rngState);
  });

  it('ends a campaign when the player loses its final province', () => {
    const campaign = createCampaignState(917);
    const barbarianArmy = campaign.armies.barbarian[0];
    if (!barbarianArmy) throw new Error('Expected a barbarian campaign army');
    const ownership = { ...campaign.ownership };
    for (const province of CAMPAIGN_PROVINCES) {
      ownership[province.id] =
        province.id === 'wars'
          ? 'poland'
          : province.id === 'krak'
            ? 'barbarian'
            : 'france';
    }
    const state = {
      ...campaign,
      ownership,
      armies: {
        ...campaign.armies,
        barbarian: [{ ...barbarianArmy, provinceId: 'krak' }],
      },
    };
    const attack = moveCampaignArmyForFaction(
      state,
      'barbarian',
      barbarianArmy.id,
      'wars',
    );
    if (attack.type !== 'battle') throw new Error('Expected a final-province battle');

    const defeated = resolveCampaignBattle(
      attack.state,
      attack.battle,
      'attacker',
    );

    expect(defeated.isOver).toBe(true);
    expect(CAMPAIGN_PROVINCES.some(
      (province) => defeated.ownership[province.id] === 'poland',
    )).toBe(false);
  });

  it('ends a campaign in victory when the player conquers every province', () => {
    const campaign = createCampaignState(918);
    const army = campaign.armies.poland[0];
    if (!army) throw new Error('Expected the Polish starting army');
    const ownership = { ...campaign.ownership };
    for (const province of CAMPAIGN_PROVINCES) {
      ownership[province.id] =
        province.id === 'wied' ? 'barbarian' : 'poland';
    }
    const state = {
      ...campaign,
      ownership,
      armies: { ...campaign.armies, barbarian: [] },
    };
    const march = moveCampaignArmy(state, army.id, 'krak');
    if (march.type !== 'moved') throw new Error('Expected a friendly march');
    const nextYear = advanceCampaignTurn(march.state);
    const attack = moveCampaignArmy(nextYear, army.id, 'wied');
    if (attack.type !== 'battle') throw new Error('Expected the final-province battle');

    const victorious = resolveCampaignBattle(
      attack.state,
      attack.battle,
      'attacker',
    );

    expect(victorious.isOver).toBe(true);
    expect(
      CAMPAIGN_PROVINCES.every(
        (province) => victorious.ownership[province.id] === 'poland',
      ),
    ).toBe(true);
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

  it('lets the campaign engine create battles for AI factions', () => {
    const campaign = createCampaignState(917);
    const army = campaign.armies.barbarian.find(
      (candidate) => candidate.provinceId === 'wied',
    );
    if (!army) throw new Error('Expected the Barbarian army in Vienna');

    const attack = moveCampaignArmyForFaction(
      campaign,
      'barbarian',
      army.id,
      'krak',
    );

    expect(attack.type).toBe('battle');
    if (attack.type !== 'battle') throw new Error('Expected a campaign battle');
    expect(attack.battle).toMatchObject({
      attackerFactionId: 'barbarian',
      defenderFactionId: 'poland',
      fromProvinceId: 'wied',
      targetProvinceId: 'krak',
    });
    expect(
      resolveCampaignBattle(attack.state, attack.battle, 'attacker')
        .pendingReward,
    ).toBeNull();
  });

  it('creates a seeded three-card reward after the player conquers a province', () => {
    const campaign = createCampaignState(919);
    const army = campaign.armies.poland[0];
    if (!army) throw new Error('Expected the Polish starting army');
    const march = moveCampaignArmy(campaign, army.id, 'krak');
    if (march.type !== 'moved') throw new Error('Expected a friendly march');
    const nextTurn = advanceCampaignTurn(march.state);
    const attack = moveCampaignArmy(nextTurn, army.id, 'wied');
    if (attack.type !== 'battle') throw new Error('Expected a campaign battle');

    const rewardState = resolveCampaignBattle(
      attack.state,
      attack.battle,
      'attacker',
    );
    const replay = resolveCampaignBattle(
      attack.state,
      attack.battle,
      'attacker',
    );
    const reward = rewardState.pendingReward;
    if (!reward) throw new Error('Expected a historical-card reward');

    expect(replay.pendingReward).toEqual(reward);
    expect(reward.cardIds).toHaveLength(3);
    expect(
      reward.cardIds.some(
        (id) =>
          CARD_DEFINITIONS.find((card) => card.id === id)?.poolGroup ===
          'poland',
      ),
    ).toBe(true);
    expect(
      reward.cardIds.some(
        (id) =>
          CARD_DEFINITIONS.find((card) => card.id === id)?.poolGroup ===
          'neutral',
      ),
    ).toBe(true);
    expect(
      reward.cardIds.every((id) =>
        CARD_DEFINITIONS.some(
          (card) => card.source === 'historical' && card.id === id,
        ),
      ),
    ).toBe(true);

    const chosen = reward.cardIds[0];
    if (!chosen) throw new Error('Expected a reward card option');
    const unlocked = chooseCampaignReward(rewardState, chosen);
    const chosenCard = CARD_DEFINITIONS.find((card) => card.id === chosen);
    expect(chosenCard).toBeDefined();
    expect(unlocked.historicalUnlocks).toEqual({
      faction:
        chosenCard?.poolGroup === 'poland'
          ? [...rewardState.historicalUnlocks.faction, chosen]
          : rewardState.historicalUnlocks.faction,
      neutral:
        chosenCard?.poolGroup === 'neutral'
          ? [...rewardState.historicalUnlocks.neutral, chosen]
          : rewardState.historicalUnlocks.neutral,
    });
    expect(unlocked.pendingReward).toBeNull();
    expect(() => advanceCampaignTurn(rewardState)).toThrow(
      'Choose a campaign reward before continuing',
    );
    expect(() => chooseCampaignReward(unlocked, chosen)).toThrow(
      'Card is not an available campaign reward',
    );
  });

  it('lets an AI army regroup to a friendly province on the front', () => {
    const campaign = createCampaignState(918);
    const army = campaign.armies.barbarian.find(
      (candidate) => candidate.provinceId === 'wied',
    );
    if (!army) throw new Error('Expected the Barbarian army in Vienna');

    const repositioned = repositionCampaignArmyForFaction(
      campaign,
      'barbarian',
      army.id,
      'lond',
    );

    expect(repositioned.armies.barbarian[0]?.provinceId).toBe('lond');
    expect(repositioned.armies.barbarian[0]?.movedThisTurn).toBe(true);
    expect(repositioned.armies.barbarian[0]?.moveStreak).toBe(1);
  });

  it('recovers unmoved armies when the campaign year ends', () => {
    const campaign = createCampaignState(919);
    const armies = {
      ...campaign.armies,
      poland: campaign.armies.poland.map((army) => ({
        ...army,
        movedThisTurn: true,
      })),
      barbarian: campaign.armies.barbarian.map((army, index) =>
        index === 0
          ? { ...army, deckSize: 14, moveStreak: 2, movedThisTurn: false }
          : army,
      ),
    };

    const nextYear = advanceCampaignTurn({ ...campaign, armies });

    expect(nextYear.armies.barbarian[0]).toMatchObject({
      deckSize: 15,
      moveStreak: 0,
      movedThisTurn: false,
    });
  });

  it('starts a siege and applies yearly attacker and defender attrition', () => {
    const campaign = createCampaignState(920);
    const army = campaign.armies.poland[0];
    if (!army) throw new Error('Expected the Polish starting army');
    const march = moveCampaignArmy(campaign, army.id, 'krak');
    if (march.type !== 'moved') throw new Error('Expected a friendly march');
    const nextYear = advanceCampaignTurn(march.state);
    const siege = beginCampaignSiege(nextYear, army.id, 'wied');

    expect(siege.armies.poland[0]?.provinceId).toBe('krak');
    expect(siege.armies.poland[0]?.movedThisTurn).toBe(true);
    expect(getCampaignSiege(siege, 'wied')).toMatchObject({
      attackerFactionId: 'poland',
      armyId: army.id,
      turns: 1,
    });

    const afterSiegeYear = advanceCampaignTurn(siege);

    expect(getCampaignSiege(afterSiegeYear, 'wied')?.turns).toBe(2);
    expect(afterSiegeYear.armies.poland[0]?.deckSize).toBe(19);
    expect(afterSiegeYear.armies.barbarian[0]?.deckSize).toBe(19);
  });

  it('starves a garrison deck without recovering it like an army', () => {
    const initial = createCampaignState(921);
    const army = initial.armies.poland[0];
    if (!army) throw new Error('Expected the Polish starting army');
    const march = moveCampaignArmy(initial, army.id, 'krak');
    if (march.type !== 'moved') throw new Error('Expected a friendly march');
    const ready = advanceCampaignTurn({
      ...march.state,
      armies: {
        ...march.state.armies,
        barbarian: march.state.armies.barbarian.filter(
          (defender) => defender.provinceId !== 'wied',
        ),
      },
    });
    const siege = beginCampaignSiege(ready, army.id, 'wied');
    const nextYear = advanceCampaignTurn(siege);

    expect(nextYear.garrisonDeck.wied).toBe(12);
  });

  it('creates a conquest army without reusing an existing army id', () => {
    const initial = createCampaignState(922);
    const startingArmy = initial.armies.poland[0];
    if (!startingArmy) throw new Error('Expected the Polish starting army');
    const army = {
      ...startingArmy,
      id: 'poland-2',
      leaderIndex: 1,
      provinceId: 'krak',
    };
    const state = {
      ...initial,
      conquests: { poland: 1 },
      armies: { ...initial.armies, poland: [army] },
    };
    const attack = moveCampaignArmyForFaction(
      state,
      'poland',
      army.id,
      'wied',
    );
    if (attack.type !== 'battle') throw new Error('Expected a campaign battle');

    const conquered = resolveCampaignBattle(state, attack.battle, 'attacker');

    expect(conquered.armies.poland.map(({ id }) => id)).toEqual([
      'poland-2',
      'poland-3',
    ]);
  });
});
