import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  applyBattleAction,
  BattleActionError,
  createBattleState,
} from '../../src/game/battle';

function createState() {
  const hero = CARD_DEFINITIONS.find((card) => card.hero && card.row === 'close');
  const units = CARD_DEFINITIONS.filter(
    (card) =>
      card.row === 'close' &&
      !card.hero &&
      !card.special &&
      !card.traitor,
  ).slice(0, 2);
  if (!hero || units.length < 2) {
    throw new Error('Expected one close hero and two close units');
  }

  return createBattleState({
    seed: 912,
    terrainId: 'plain',
    player: {
      factionId: 'poland',
      leaderId: 'pl_l1',
      hand: [hero, ...units].map((card, index) => ({
        uid: `player-${index}`,
        definitionId: card.id,
        damage: 0,
        bonus: 0,
      })),
    },
    ai: { factionId: 'france', leaderId: 'fr_l1' },
  });
}

describe('battle orders', () => {
  it('lets Natarcie boost only the first non-hero close unit', () => {
    const selected = applyBattleAction(createState(), {
      type: 'CHOOSE_ORDER',
      actor: 'player',
      order: 'natarcie',
    });
    const hero = applyBattleAction(selected.state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'player-0',
      row: 'close',
    });
    const aiPass = applyBattleAction(hero.state, {
      type: 'PASS',
      actor: 'ai',
    });
    const firstUnit = applyBattleAction(aiPass.state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'player-1',
      row: 'close',
    });
    const secondUnit = applyBattleAction(firstUnit.state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'player-2',
      row: 'close',
    });

    expect(hero.state.sides.player.board.close[0].bonus).toBe(0);
    expect(hero.state.sides.player.orderTriggered).toBe(false);
    expect(firstUnit.state.sides.player.board.close[1].bonus).toBe(3);
    expect(secondUnit.state.sides.player.board.close[2].bonus).toBe(0);
    expect(secondUnit.state.sides.player.activeOrder).toBe('natarcie');
    expect(secondUnit.state.sides.player.orderTriggered).toBe(true);
    expect(firstUnit.events).toContainEqual({
      type: 'order-triggered',
      actor: 'player',
      order: 'natarcie',
    });
  });

  it('allows each order only once per battle', () => {
    const selected = applyBattleAction(createState(), {
      type: 'CHOOSE_ORDER',
      actor: 'player',
      order: 'natarcie',
    });
    const playerPass = applyBattleAction(selected.state, {
      type: 'PASS',
      actor: 'player',
    });
    const aiPass = applyBattleAction(playerPass.state, {
      type: 'PASS',
      actor: 'ai',
    });
    const ended = applyBattleAction(aiPass.state, { type: 'END_ROUND' });
    const nextRound = applyBattleAction(ended.state, {
      type: 'START_NEXT_ROUND',
      winner: 'draw',
    });

    expect(nextRound.state.sides.player.activeOrder).toBeNull();
    expect(nextRound.state.sides.player.ordersUsed.natarcie).toBe(true);
    expect(() =>
      applyBattleAction(nextRound.state, {
        type: 'CHOOSE_ORDER',
        actor: 'player',
        order: 'natarcie',
      }),
    ).toThrow(BattleActionError);
  });

  it('lets Salwa damage the chosen enemy on the first ranged or siege play', () => {
    const close = CARD_DEFINITIONS.find(
      (card) => card.row === 'close' && !card.hero && !card.special && !card.traitor,
    );
    const siege = CARD_DEFINITIONS.find(
      (card) => card.row === 'siege' && !card.hero && !card.special && !card.traitor,
    );
    const enemy = CARD_DEFINITIONS.find(
      (card) => !card.hero && !card.special && !card.traitor,
    );
    if (!close || !siege || !enemy) {
      throw new Error('Expected close, siege, and enemy unit definitions');
    }

    const state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [
          { uid: 'close', definitionId: close.id, damage: 0, bonus: 0 },
          { uid: 'siege', definitionId: siege.id, damage: 0, bonus: 0 },
        ],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const withEnemies = {
      ...state,
      sides: {
        ...state.sides,
        ai: {
          ...state.sides.ai,
          board: {
            ...state.sides.ai.board,
            close: [
              { uid: 'default', definitionId: enemy.id, damage: 0, bonus: 0 },
              { uid: 'chosen', definitionId: enemy.id, damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };
    const selected = applyBattleAction(withEnemies, {
      type: 'CHOOSE_ORDER',
      actor: 'player',
      order: 'salwa',
    });
    const closePlayed = applyBattleAction(selected.state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'close',
      row: 'close',
    });
    const aiPass = applyBattleAction(closePlayed.state, {
      type: 'PASS',
      actor: 'ai',
    });
    const siegePlayed = applyBattleAction(aiPass.state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'siege',
      row: 'siege',
      salwaTargetUid: 'chosen',
    });

    expect(closePlayed.state.sides.player.orderTriggered).toBe(false);
    expect(siegePlayed.state.sides.player.orderTriggered).toBe(true);
    expect(siegePlayed.state.sides.ai.board.close[0].damage).toBe(0);
    expect(siegePlayed.state.sides.ai.board.close[1].damage).toBe(2);
    expect(siegePlayed.events).toContainEqual({
      type: 'order-triggered',
      actor: 'player',
      order: 'salwa',
    });
  });

  it('preserves Salwa triggering on a ranged hero when a single enemy is available', () => {
    const hero = CARD_DEFINITIONS.find(
      (card) => card.row === 'ranged' && card.hero,
    );
    const enemy = CARD_DEFINITIONS.find(
      (card) => !card.hero && !card.special && !card.traitor,
    );
    if (!hero || !enemy) throw new Error('Expected ranged hero and enemy unit');

    const state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [{ uid: 'hero', definitionId: hero.id, damage: 0, bonus: 0 }],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const withEnemy = {
      ...state,
      sides: {
        ...state.sides,
        ai: {
          ...state.sides.ai,
          board: {
            ...state.sides.ai.board,
            close: [
              { uid: 'enemy', definitionId: enemy.id, damage: 0, bonus: 0 },
            ],
          },
        },
      },
    };
    const selected = applyBattleAction(withEnemy, {
      type: 'CHOOSE_ORDER',
      actor: 'player',
      order: 'salwa',
    });
    const result = applyBattleAction(selected.state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'hero',
      row: 'ranged',
    });

    expect(result.state.sides.player.orderTriggered).toBe(true);
    expect(result.state.sides.ai.board.close[0].damage).toBe(2);
  });
});
