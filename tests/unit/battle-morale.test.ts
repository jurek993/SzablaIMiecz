import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import type { BattleRow, BattleSideState, CardInstance } from '../../src/game/battle';
import { scoreRow } from '../../src/game/scoring';

type MoraleSide = BattleSideState & {
  morale: Record<BattleRow, number>;
};

function createSide(cards: CardInstance[], moraleLevel: number): MoraleSide {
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
    deck: [],
    hand: [],
    grave: [],
    board: { close: cards, ranged: [], siege: [] },
    reserve: null,
    fortification: null,
    fortificationDestroyed: false,
    hiddenOrder: null,
    morale: { close: moraleLevel, ranged: moraleLevel, siege: moraleLevel },
    rowDebuff: { close: 0, ranged: 0, siege: 0 },
    rowBonus: { close: 0, ranged: 0, siege: 0 },
  };
}

describe('morale scoring', () => {
  it('applies each current morale tier to a row with units', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) => card.row === 'close' && !card.hero && !card.special && !card.traitor,
    );
    if (!unit) throw new Error('Expected a close-row unit definition');

    const deltas = new Map([
      [-2, -3],
      [-1, -1],
      [0, 0],
      [1, 1],
      [2, 3],
    ]);

    for (const [level, moraleDelta] of deltas) {
      expect(
        scoreRow(createSide([{ uid: 'unit', definitionId: unit.id, damage: 0, bonus: 0 }], level), 'close'),
      ).toEqual({
        cardsSum: unit.str,
        moraleDelta,
        terrainDelta: 0,
        total: Math.max(0, unit.str + moraleDelta),
        hasUnits: true,
      });
    }
  });

  it('does not score morale on an empty row', () => {
    expect(scoreRow(createSide([], 2), 'siege')).toEqual({
      cardsSum: 0,
      moraleDelta: 0,
      terrainDelta: 0,
      total: 0,
      hasUnits: false,
    });
  });
});
