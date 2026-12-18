import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import type { BattleSideState, CardInstance } from '../../src/game/battle';
import { scoreCard, scoreRow, scoreSide } from '../../src/game/scoring';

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
    firstSiegeDmgReduced: false,
    vaubanShieldUsed: false,
    horn: { close: false, ranged: false, siege: false },
    fireTokens: 0,
    powder: 1,
    ordersUsed: { natarcie: false, salwa: false, manewr: false },
    activeOrder: null,
    orderTriggered: false,
    morale: { close: 0, ranged: 0, siege: 0 },
    rowDebuff: { close: 0, ranged: 0, siege: 0 },
    deck: [],
    hand: [],
    grave: [],
    board: { close: cards, ranged: [], siege: [] },
  };
}

describe('battle scoring', () => {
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
});
