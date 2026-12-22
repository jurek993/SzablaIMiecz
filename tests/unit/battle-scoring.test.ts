import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  createBattleState,
  type BattleRow,
  type BattleSideState,
  type BattleState,
  type CardInstance,
} from '../../src/game/battle';
import {
  getBattleWinner,
  scoreBattleCard,
  scoreCard,
  scoreRow,
  scoreSide,
} from '../../src/game/scoring';

function instance(definitionId: string, uid: string, damage = 0, bonus = 0): CardInstance {
  return { uid, definitionId, damage, bonus };
}

function sideWithCloseCards(cards: CardInstance[]): BattleSideState {
  return {
    factionId: 'poland',
    leaderId: 'pl_l1',
    leaderUsed: false,
    gems: 2,
    passed: false,
    firstCloseDone: false,
    firstSiegeDmgReduced: false,
    vaubanShieldUsed: false,
    playedSiegeThisRound: false,
    unitDiedThisRound: false,
    horn: { close: false, ranged: false, siege: false },
    fireTokens: 0,
    powder: 1,
    artilleryShotUsedRound: false,
    ordersUsed: { natarcie: false, salwa: false, manewr: false },
    activeOrder: null,
    orderTriggered: false,
    morale: { close: 0, ranged: 0, siege: 0 },
    rowDebuff: { close: 0, ranged: 0, siege: 0 },
    rowBonus: { close: 0, ranged: 0, siege: 0 },
    deck: [],
    hand: [],
    grave: [],
    board: { close: cards, ranged: [], siege: [] },
    reserve: null,
    fortification: null,
    fortificationDestroyed: false,
    hiddenOrder: null,
  };
}

function battleState(
  terrainId: BattleState['terrainId'],
  playerBoard: Partial<Record<BattleRow, CardInstance[]>> = {},
  aiBoard: Partial<Record<BattleRow, CardInstance[]>> = {},
): BattleState {
  const state = createBattleState({
    seed: 912,
    terrainId,
    player: { factionId: 'poland', leaderId: 'pl_l1' },
    ai: { factionId: 'france', leaderId: 'fr_l1' },
  });
  return {
    ...state,
    sides: {
      ...state.sides,
      player: {
        ...state.sides.player,
        board: { ...state.sides.player.board, ...playerBoard },
      },
      ai: {
        ...state.sides.ai,
        board: { ...state.sides.ai.board, ...aiBoard },
      },
    },
  };
}

describe('battle scoring', () => {
  it('scores Dzik and gives a tied round to the French faction', () => {
    const boar = CARD_DEFINITIONS.find((card) => card.ability === 'hist_dzik');
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!boar || !unit) throw new Error('Expected Dzik and a close unit');

    expect(
      getBattleWinner(
        battleState('plain', { close: [instance(boar.id, 'boar')] }),
      ),
    ).toBe('player');
    expect(
      getBattleWinner(
        battleState(
          'plain',
          { close: [instance(unit.id, 'player-unit')] },
          { close: [instance(unit.id, 'ai-unit')] },
        ),
      ),
    ).toBe('ai');
  });

  it('scores a basic unit from strength, bonus, and damage with a floor of one', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) => card.row === 'close' && !card.hero && !card.special && !card.traitor,
    );
    if (!unit) throw new Error('Expected a close-row unit definition');

    expect(scoreCard(instance(unit.id, 'unit', 2, 1))).toBe(
      Math.max(1, unit.str - 1),
    );
    expect(scoreCard(instance(unit.id, 'unit', 0, 3))).toBe(unit.str + 3);
  });

  it('keeps hero strength fixed and excludes special and traitor cards', () => {
    const hero = CARD_DEFINITIONS.find((card) => card.hero);
    const special = CARD_DEFINITIONS.find((card) => card.special);
    const traitor = CARD_DEFINITIONS.find((card) => card.traitor);
    if (!hero || !special || !traitor) {
      throw new Error('Expected hero, special, and traitor definitions');
    }

    expect(scoreCard(instance(hero.id, 'hero', 9, 8))).toBe(hero.str);
    expect(scoreCard(instance(special.id, 'special'))).toBe(0);
    expect(scoreCard(instance(traitor.id, 'traitor'))).toBe(0);
  });

  it('excludes Dzik until the round-end scoring option is enabled', () => {
    const boar = CARD_DEFINITIONS.find((card) => card.ability === 'hist_dzik');
    if (!boar) throw new Error('Expected Dzik definition');

    const side = sideWithCloseCards([instance(boar.id, 'boar')]);

    expect(scoreCard(instance(boar.id, 'boar'))).toBe(0);
    expect(scoreRow(side, 'close').total).toBe(0);
    expect(scoreSide(side)).toBe(0);
    expect(scoreSide(side, { includeDzik: true })).toBe(boar.str);
  });

  it('counts spies on both sides for the Gwardia Intrygi scoring effect', () => {
    const synergy = CARD_DEFINITIONS.find(
      (card) => card.ability === 'spy_synergy',
    );
    const spy = CARD_DEFINITIONS.find((card) => card.ability === 'spy');
    if (!synergy || !spy) {
      throw new Error('Expected spy synergy and spy definitions');
    }

    const synergyCard = instance(synergy.id, 'synergy');
    const stateWithoutSpies = battleState('plain', {
      close: [synergyCard],
    });
    const stateWithSpies = battleState(
      'plain',
      {
        close: [synergyCard],
        ranged: [instance(spy.id, 'player-spy')],
      },
      {
        ranged: [instance(spy.id, 'ai-spy')],
      },
    );

    expect(
      scoreBattleCard(stateWithoutSpies, 'player', 'close', synergyCard),
    ).toBe(synergy.str);
    expect(
      scoreBattleCard(stateWithSpies, 'player', 'close', synergyCard),
    ).toBe(synergy.str + 4);
  });

  it('applies the French spy strength penalty through battle scoring', () => {
    const spy = CARD_DEFINITIONS.find((card) => card.ability === 'spy');
    if (!spy) throw new Error('Expected spy definition');
    const frenchSpy = instance(spy.id, 'french-spy');
    const polishSpy = instance(spy.id, 'polish-spy');
    const frenchState = battleState('plain', {}, { ranged: [frenchSpy] });
    const polishState = battleState('plain', { ranged: [polishSpy] });

    expect(scoreBattleCard(frenchState, 'ai', 'ranged', frenchSpy)).toBe(
      spy.str - 1,
    );
    expect(scoreBattleCard(polishState, 'player', 'ranged', polishSpy)).toBe(
      spy.str,
    );
  });

  it('scores no row containing only non-unit cards', () => {
    const special = CARD_DEFINITIONS.find((card) => card.special);
    if (!special) throw new Error('Expected a special card definition');

    const rowScore = scoreRow(
      sideWithCloseCards([instance(special.id, 'special')]),
      'close',
    );

    expect(rowScore).toEqual({
      cardsSum: 0,
      moraleDelta: 0,
      terrainDelta: 0,
      total: 0,
      hasUnits: false,
    });
  });

  it('applies registered historical battle-scoring effects', () => {
    const wybraniecka = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_wybraniecka',
    );
    const officer = CARD_DEFINITIONS.find(
      (card) => card.subTags?.includes('oficer'),
    );
    const tercio = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_tercio_flandes',
    );
    const pike = CARD_DEFINITIONS.find(
      (card) =>
        card.id !== tercio?.id &&
        (card.subTags?.includes('pikinierzy') ||
          card.subTags?.includes('arkebuzerzy')),
    );
    const cossack = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_kozacy_zap',
    );
    const alba = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_alba',
    );
    const kordecki = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_kordecki',
    );
    const vauban = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_vauban',
    );
    const unit = CARD_DEFINITIONS.find(
      (card) => !card.hero && !card.special && !card.traitor,
    );
    const hero = CARD_DEFINITIONS.find((card) => card.hero);
    if (
      !wybraniecka ||
      !officer ||
      !tercio ||
      !pike ||
      !cossack ||
      !alba ||
      !kordecki ||
      !vauban ||
      !unit ||
      !hero
    ) {
      throw new Error('Expected historical scoring and unit definitions');
    }

    const wybranieckaInstance = instance(wybraniecka.id, 'wybraniecka');
    const officerState = battleState('plain', {
      close: [wybranieckaInstance],
      siege: [instance(officer.id, 'officer')],
    });
    expect(
      scoreBattleCard(
        officerState,
        'player',
        'close',
        wybranieckaInstance,
      ),
    ).toBe(wybraniecka.str + 1);

    const tercioInstance = instance(tercio.id, 'tercio');
    const tercioState = battleState('plain', {
      close: [tercioInstance],
      ranged: [instance(pike.id, 'pike')],
    });
    expect(
      scoreBattleCard(tercioState, 'player', 'close', tercioInstance),
    ).toBe(tercio.str + 1);

    const cossackInstance = instance(cossack.id, 'cossack');
    const plainState = battleState('plain', { close: [cossackInstance] });
    const riverState = battleState('river', { close: [cossackInstance] });
    expect(scoreBattleCard(plainState, 'player', 'close', cossackInstance)).toBe(
      cossack.str,
    );
    expect(scoreBattleCard(riverState, 'player', 'close', cossackInstance)).toBe(
      cossack.str + 2,
    );

    const rangedUnit = instance(unit.id, 'ranged-unit');
    const albaState = battleState(
      'plain',
      { ranged: [rangedUnit] },
      { ranged: [instance(alba.id, 'alba')] },
    );
    expect(
      scoreBattleCard(albaState, 'player', 'ranged', rangedUnit),
    ).toBe(Math.max(1, unit.str - 1));
    expect(
      scoreBattleCard(
        albaState,
        'player',
        'ranged',
        instance(hero.id, 'hero'),
      ),
    ).toBe(hero.str);

    const rangedKordeckiState = battleState('fortress', {
      ranged: [
        instance(kordecki.id, 'kordecki'),
        instance(unit.id, 'kordecki-target'),
      ],
    });
    expect(
      scoreBattleCard(
        rangedKordeckiState,
        'player',
        'ranged',
        instance(unit.id, 'kordecki-target'),
      ),
    ).toBe(unit.str + 1);
    const siegeVaubanState = battleState('fortress', {
      siege: [instance(vauban.id, 'vauban'), instance(unit.id, 'vauban-target')],
    });
    expect(
      scoreBattleCard(
        siegeVaubanState,
        'player',
        'siege',
        instance(unit.id, 'vauban-target'),
      ),
    ).toBe(unit.str + 1);
  });

  it('applies adjacent Tabor and Cauldron support to eligible units', () => {
    const tabor = CARD_DEFINITIONS.find((card) => card.ability === 'hist_tabor');
    const cauldron = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_kociol',
    );
    const infantry = CARD_DEFINITIONS.find(
      (card) =>
        card.id !== cauldron?.id &&
        !card.hero &&
        !card.special &&
        !card.traitor &&
        (card.subTags?.includes('piechota') ||
          card.subTags?.includes('janczarzy')),
    );
    const cavalry = CARD_DEFINITIONS.find(
      (card) =>
        !card.hero &&
        !card.special &&
        !card.traitor &&
        !card.subTags?.includes('piechota') &&
        !card.subTags?.includes('janczarzy'),
    );
    if (!tabor || !cauldron || !infantry || !cavalry) {
      throw new Error('Expected Tabor, Cauldron, infantry, and cavalry definitions');
    }

    const taborTarget = instance(infantry.id, 'tabor-target');
    const taborState = battleState('plain', {
      ranged: [taborTarget, instance(tabor.id, 'tabor')],
    });
    expect(
      scoreBattleCard(taborState, 'player', 'ranged', taborTarget),
    ).toBe(infantry.str + 1);

    const infantryTarget = instance(infantry.id, 'infantry-target');
    const cauldronState = battleState('plain', {
      ranged: [infantryTarget, instance(cauldron.id, 'cauldron')],
    });
    expect(
      scoreBattleCard(cauldronState, 'player', 'ranged', infantryTarget),
    ).toBe(infantry.str + 1);

    const cavalryTarget = instance(cavalry.id, 'cavalry-target');
    const cavalryState = battleState('plain', {
      ranged: [cavalryTarget, instance(cauldron.id, 'cauldron')],
    });
    expect(
      scoreBattleCard(cavalryState, 'player', 'ranged', cavalryTarget),
    ).toBe(cavalry.str);
  });

  it('doubles bond strength only when a matching copy shares the row', () => {
    const bond = CARD_DEFINITIONS.find((card) => card.ability === 'bond');
    if (!bond || !bond.bondKey) throw new Error('Expected a bonded unit definition');

    const first = instance(bond.id, 'bond-first');
    const loneState = battleState('plain', { close: [first] });
    const pairedState = battleState('plain', {
      close: [first, instance(bond.id, 'bond-second')],
    });
    const differentRowState = battleState('plain', {
      close: [first],
      ranged: [instance(bond.id, 'bond-other-row')],
    });

    expect(scoreBattleCard(loneState, 'player', 'close', first)).toBe(bond.str);
    expect(scoreBattleCard(pairedState, 'player', 'close', first)).toBe(
      bond.str * 2,
    );
    expect(
      scoreBattleCard(differentRowState, 'player', 'close', first),
    ).toBe(bond.str);
  });

  it('applies officer aura and row synergy unless weather suppresses them', () => {
    const officer = CARD_DEFINITIONS.find(
      (card) => card.ability === 'morale' && card.row === 'close',
    );
    const formation = CARD_DEFINITIONS.find(
      (card) => card.ability === 'row_synergy' && card.row === 'close',
    );
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        card.ability !== 'morale' &&
        card.ability !== 'row_synergy' &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!officer || !formation || !unit) {
      throw new Error('Expected officer, formation, and close unit definitions');
    }

    const target = instance(unit.id, 'target');
    const auraState = battleState('plain', {
      close: [target, instance(officer.id, 'officer')],
    });
    expect(scoreBattleCard(auraState, 'player', 'close', target)).toBe(
      unit.str + 1,
    );
    const frostedAura = {
      ...auraState,
      weather: { ...auraState.weather, frost: true },
    };
    expect(scoreBattleCard(frostedAura, 'player', 'close', target)).toBe(
      unit.minWeatherStr || 1,
    );

    const formationCard = instance(formation.id, 'formation');
    const formationState = battleState('plain', {
      close: [
        formationCard,
        instance(unit.id, 'unit-one'),
        instance(unit.id, 'unit-two'),
      ],
    });
    expect(
      scoreBattleCard(
        formationState,
        'player',
        'close',
        formationCard,
      ),
    ).toBe(formation.str + 2);
    const frostedFormation = {
      ...formationState,
      weather: { ...formationState.weather, frost: true },
    };
    expect(
      scoreBattleCard(
        frostedFormation,
        'player',
        'close',
        formationCard,
      ),
    ).toBe(formation.minWeatherStr || 1);
  });
});
