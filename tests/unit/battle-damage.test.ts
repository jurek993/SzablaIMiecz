import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  applyBattleAction,
  createBattleState,
  type BattleRow,
} from '../../src/game/battle';

function createState(
  cards: Array<{
    uid: string;
    definitionId: string;
    damage: number;
    bonus: number;
    terrainPenalty?: number;
  }>,
  terrainId = 'plain',
  targetRow: BattleRow = 'close',
  screenCards: Array<{
    uid: string;
    definitionId: string;
    damage: number;
    bonus: number;
    terrainPenalty?: number;
  }> = [],
) {
  const state = createBattleState({
    seed: 912,
    terrainId,
    player: { factionId: 'poland', leaderId: 'pl_l1' },
    ai: { factionId: 'france', leaderId: 'fr_l1' },
  });

  const board = { ...state.sides.ai.board, [targetRow]: cards };
  if (targetRow !== 'close') board.close = screenCards;

  return {
    ...state,
    sides: {
      ...state.sides,
      ai: {
        ...state.sides.ai,
        board,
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

  it('reduces ranged damage by the infantry screen and forest terrain', () => {
    const target = CARD_DEFINITIONS.find(
      (card) => card.row === 'ranged' && !card.hero && !card.special && !card.traitor,
    );
    const screen = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'close' &&
        card.subTags?.some((tag) =>
          ['piechota', 'pikinierzy', 'oslona'].includes(tag),
        ),
    );
    if (!target || !screen) {
      throw new Error('Expected ranged unit and infantry screen definitions');
    }

    const result = applyBattleAction(
      createState(
        [{ uid: 'target', definitionId: target.id, damage: 0, bonus: 0 }],
        'forest',
        'ranged',
        [{ uid: 'screen', definitionId: screen.id, damage: 0, bonus: 0 }],
      ),
      {
        type: 'DEAL_DAMAGE',
        actor: 'player',
        target: 'ai',
        row: 'ranged',
        cardUid: 'target',
        amount: 3,
      },
    );

    expect(result.state.sides.ai.board.ranged[0].damage).toBe(1);
    expect(result.events[0]).toMatchObject({
      type: 'damage-applied',
      amount: 1,
    });
  });

  it('uses the fortress siege reduction once per attacking side each round', () => {
    const target = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'siege' &&
        card.str >= 4 &&
        !card.hero &&
        !card.special &&
        !card.traitor,
    );
    if (!target) throw new Error('Expected a durable siege unit');

    const initial = createState(
      [{ uid: 'target', definitionId: target.id, damage: 0, bonus: 0 }],
      'fortress',
      'siege',
    );
    const first = applyBattleAction(initial, {
      type: 'DEAL_DAMAGE',
      actor: 'player',
      target: 'ai',
      row: 'siege',
      cardUid: 'target',
      amount: 3,
      fromSiegeEffect: true,
    });
    const second = applyBattleAction(first.state, {
      type: 'DEAL_DAMAGE',
      actor: 'player',
      target: 'ai',
      row: 'siege',
      cardUid: 'target',
      amount: 3,
      fromSiegeEffect: true,
    });

    expect(first.events[0]).toMatchObject({ type: 'damage-applied', amount: 2 });
    expect(second.events[0]).toMatchObject({ type: 'damage-applied', amount: 3 });
  });

  it('uses the Vauban siege shield once per defending side each round', () => {
    const target = CARD_DEFINITIONS.find(
      (card) =>
        card.row === 'siege' &&
        !card.hero &&
        !card.special &&
        !card.traitor &&
        card.ability !== 'hist_vauban',
    );
    const vauban = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_vauban',
    );
    if (!target || !vauban) throw new Error('Expected siege unit and Vauban');

    const state = createState(
      [{ uid: 'target', definitionId: target.id, damage: 0, bonus: 0 }],
      'plain',
      'siege',
    );
    const guardedState = {
      ...state,
      sides: {
        ...state.sides,
        ai: {
          ...state.sides.ai,
          board: {
            ...state.sides.ai.board,
            siege: [
              ...state.sides.ai.board.siege,
              { uid: 'vauban', definitionId: vauban.id, damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };
    const first = applyBattleAction(guardedState, {
      type: 'DEAL_DAMAGE',
      actor: 'player',
      target: 'ai',
      row: 'siege',
      cardUid: 'target',
      amount: 3,
    });
    const second = applyBattleAction(first.state, {
      type: 'DEAL_DAMAGE',
      actor: 'player',
      target: 'ai',
      row: 'siege',
      cardUid: 'target',
      amount: 3,
    });

    expect(first.events[0]).toMatchObject({ type: 'damage-applied', amount: 1 });
    expect(second.events[0]).toMatchObject({ type: 'damage-applied', amount: 3 });
    expect(second.state.sides.ai.vaubanShieldUsed).toBe(true);
  });

  it('lowers close and ranged morale when the Janissary Cauldron dies', () => {
    const cauldron = CARD_DEFINITIONS.find(
      (card) => card.ability === 'hist_kociol',
    );
    if (!cauldron) throw new Error('Expected the Janissary Cauldron definition');

    const state = createState(
      [{ uid: 'cauldron', definitionId: cauldron.id, damage: 0, bonus: 0 }],
      'plain',
      'ranged',
    );
    const initial = {
      ...state,
      sides: {
        ...state.sides,
        ai: {
          ...state.sides.ai,
          morale: { close: 0, ranged: -1, siege: 2 },
        },
      },
    };
    const result = applyBattleAction(initial, {
      type: 'DEAL_DAMAGE',
      actor: 'player',
      target: 'ai',
      row: 'ranged',
      cardUid: 'cauldron',
      amount: cauldron.str,
    });

    expect(result.state.sides.ai.morale).toEqual({
      close: -1,
      ranged: -2,
      siege: 2,
    });
    expect(result.events).toContainEqual({
      type: 'morale-changed',
      actor: 'player',
      target: 'ai',
      row: 'close',
      delta: -1,
      morale: -1,
    });
    expect(result.events).toContainEqual({
      type: 'morale-changed',
      actor: 'player',
      target: 'ai',
      row: 'ranged',
      delta: -1,
      morale: -2,
    });
  });
});
