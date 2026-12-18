import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import { applyBattleAction, createBattleState } from '../../src/game/battle';

function createState(
  cards: Array<{
    uid: string;
    definitionId: string;
    damage: number;
    bonus: number;
    terrainPenalty?: number;
  }>,
) {
  const state = createBattleState({
    seed: 912,
    terrainId: 'plain',
    player: { factionId: 'poland', leaderId: 'pl_l1' },
    ai: { factionId: 'france', leaderId: 'fr_l1' },
  });

  return {
    ...state,
    sides: {
      ...state.sides,
      ai: {
        ...state.sides.ai,
        board: { ...state.sides.ai.board, close: cards },
      },
    },
  };
}

describe('battle damage and death', () => {
  it('applies damage and moves a defeated unit to the grave with combat modifiers cleared', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) =>
        !card.hero &&
        !card.special &&
        !card.traitor &&
        card.ability !== 'bond',
    );
    if (!unit) throw new Error('Expected a non-bond combat unit');

    const initial = createState([
      {
        uid: 'target',
        definitionId: unit.id,
        damage: 0,
        bonus: 1,
        terrainPenalty: 1,
      },
    ]);
    const result = applyBattleAction(initial, {
      type: 'DEAL_DAMAGE',
      actor: 'player',
      target: 'ai',
      row: 'close',
      cardUid: 'target',
      amount: unit.str + 2,
    });

    expect(result.state.sides.ai.board.close).toEqual([]);
    expect(result.state.sides.ai.grave).toEqual([
      {
        uid: 'target',
        definitionId: unit.id,
        damage: 0,
        bonus: 0,
        terrainPenalty: 0,
      },
    ]);
    expect(initial.sides.ai.board.close[0].damage).toBe(0);
    expect(result.events).toEqual([
      {
        type: 'damage-applied',
        actor: 'player',
        target: 'ai',
        row: 'close',
        cardUid: 'target',
        amount: unit.str + 2,
      },
      {
        type: 'unit-died',
        target: 'ai',
        row: 'close',
        cardUid: 'target',
      },
    ]);
  });

  it('counts bonded units together when determining whether damage defeats one', () => {
    const bonded = CARD_DEFINITIONS.find((card) => card.ability === 'bond');
    if (!bonded) throw new Error('Expected a bonded unit definition');

    const result = applyBattleAction(
      createState([
        {
          uid: 'bond-1',
          definitionId: bonded.id,
          damage: 0,
          bonus: 0,
        },
        {
          uid: 'bond-2',
          definitionId: bonded.id,
          damage: 0,
          bonus: 0,
        },
      ]),
      {
        type: 'DEAL_DAMAGE',
        actor: 'player',
        target: 'ai',
        row: 'close',
        cardUid: 'bond-1',
        amount: bonded.str * 2 - 1,
      },
    );

    expect(result.state.sides.ai.board.close[0].damage).toBe(
      bonded.str * 2 - 1,
    );
    expect(result.state.sides.ai.grave).toEqual([]);
    expect(result.events).toHaveLength(1);
  });

  it('does not damage heroes, special cards, or traitors', () => {
    for (const card of [
      CARD_DEFINITIONS.find((definition) => definition.hero),
      CARD_DEFINITIONS.find((definition) => definition.special),
      CARD_DEFINITIONS.find((definition) => definition.traitor),
    ]) {
      if (!card) throw new Error('Expected hero, special, and traitor cards');

      const state = createState([
        { uid: card.id, definitionId: card.id, damage: 0, bonus: 0 },
      ]);
      const result = applyBattleAction(state, {
        type: 'DEAL_DAMAGE',
        actor: 'player',
        target: 'ai',
        row: 'close',
        cardUid: card.id,
        amount: 2,
      });

      expect(result.state).toBe(state);
      expect(result.events).toEqual([]);
    }
  });

  it('rejects damage to a card that is not on the target row', () => {
    expect(() =>
      applyBattleAction(createState([]), {
        type: 'DEAL_DAMAGE',
        actor: 'player',
        target: 'ai',
        row: 'close',
        cardUid: 'missing',
        amount: 1,
      }),
    ).toThrow();
  });
});
