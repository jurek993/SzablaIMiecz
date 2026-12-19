import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  applyBattleAction,
  BattleActionError,
  createBattleState,
} from '../../src/game/battle';

function createState(starter: 'player' | 'ai' = 'player') {
  return createBattleState({
    seed: 912,
    terrainId: 'plain',
    starter,
    player: { factionId: 'poland', leaderId: 'pl_l1' },
    ai: { factionId: 'france', leaderId: 'fr_l1' },
  });
}

function instance(definitionId: string, uid: string) {
  return { uid, definitionId, damage: 0, bonus: 0 };
}

describe('battle state and pass actions', () => {
  it('starts on the configured side with independent empty battle zones', () => {
    const state = createState('ai');

    expect(state).toMatchObject({
      round: 1,
      phase: 'AI_TURN',
      activePlayer: 'ai',
      seed: 912,
      rngState: 912,
      terrainId: 'plain',
    });
    expect(state.sides.player.gems).toBe(2);
    expect(state.sides.player.board).toEqual({
      close: [],
      ranged: [],
      siege: [],
    });
    expect(state.sides.player.board).not.toBe(state.sides.ai.board);
  });

  it('passes control to the opponent and ends the round after both pass', () => {
    const initial = createState();
    const playerPass = applyBattleAction(initial, {
      type: 'PASS',
      actor: 'player',
    });

    expect(playerPass.state.activePlayer).toBe('ai');
    expect(playerPass.state.phase).toBe('AI_TURN');
    expect(playerPass.state.sides.player.passed).toBe(true);
    expect(initial.sides.player.passed).toBe(false);
    expect(playerPass.events).toEqual([
      { type: 'side-passed', actor: 'player', round: 1 },
    ]);

    const aiPass = applyBattleAction(playerPass.state, {
      type: 'PASS',
      actor: 'ai',
    });
    expect(aiPass.state.phase).toBe('ROUND_PENDING');
    expect(aiPass.state.activePlayer).toBeNull();
    expect(aiPass.state.sides.ai.passed).toBe(true);
    expect(aiPass.events).toEqual([
      { type: 'side-passed', actor: 'ai', round: 1 },
      { type: 'round-pending', round: 1 },
    ]);
  });

  it('rejects actions from an inactive side', () => {
    expect(() =>
      applyBattleAction(createState(), { type: 'PASS', actor: 'ai' }),
    ).toThrow(BattleActionError);
  });

  it('moves a unit from hand to its selected row and advances the turn', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) => card.row === 'close' && !card.special && !card.traitor,
    );
    if (!unit) throw new Error('Expected a close-row unit definition');

    const initial = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [instance(unit.id, 'p-1')],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const result = applyBattleAction(initial, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'p-1',
      row: 'close',
    });

    expect(result.state.sides.player.hand).toEqual([]);
    expect(result.state.sides.player.board.close).toEqual([
      instance(unit.id, 'p-1'),
    ]);
    expect(result.state.phase).toBe('AI_TURN');
    expect(initial.sides.player.hand).toEqual([instance(unit.id, 'p-1')]);
    expect(result.events).toEqual([
      {
        type: 'card-played',
        actor: 'player',
        cardUid: 'p-1',
        definitionId: unit.id,
        row: 'close',
      },
    ]);
  });

  it('allows agile units in close or ranged, but not siege', () => {
    const agile = CARD_DEFINITIONS.find(
      (card) => card.row === 'agile' && !card.special && !card.traitor,
    );
    if (!agile) throw new Error('Expected an agile unit definition');

    const state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [instance(agile.id, 'p-agile')],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });

    expect(
      applyBattleAction(state, {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'p-agile',
        row: 'ranged',
      }).state.sides.player.board.ranged,
    ).toEqual([instance(agile.id, 'p-agile')]);
    expect(() =>
      applyBattleAction(state, {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'p-agile',
        row: 'siege',
      }),
    ).toThrow(BattleActionError);
  });

  it('resolves a registered special card effect instead of placing it', () => {
    const special = CARD_DEFINITIONS.find(
      (card) => card.special && card.ability === 'hist_cabinet_noir',
    );
    if (!special) throw new Error('Expected an unregistered special card');

    const state = createBattleState({
      seed: 912,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [instance(special.id, 'p-special')],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });

    const result = applyBattleAction(state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'p-special',
      row: 'close',
    });

    expect(result.state.sides.player.board.close).toEqual([]);
    expect(result.state.sides.player.grave).toContainEqual(
      instance(special.id, 'p-special'),
    );
    expect(result.state.sides.player.fireTokens).toBe(1);
  });

  it('keeps the active side moving after its opponent has passed', () => {
    const unit = CARD_DEFINITIONS.find(
      (card) => card.row === 'close' && !card.special && !card.traitor,
    );
    if (!unit) throw new Error('Expected a close-row unit definition');

    const playerPass = applyBattleAction(createState(), {
      type: 'PASS',
      actor: 'player',
    });
    const aiState = {
      ...playerPass.state,
      sides: {
        ...playerPass.state.sides,
        ai: {
          ...playerPass.state.sides.ai,
          hand: [instance(unit.id, 'ai-1')],
        },
      },
    };
    const result = applyBattleAction(aiState, {
      type: 'PLAY_CARD',
      actor: 'ai',
      cardUid: 'ai-1',
      row: 'close',
    });

    expect(result.state.phase).toBe('AI_TURN');
    expect(result.state.activePlayer).toBe('ai');
    expect(result.state.sides.player.passed).toBe(true);
  });

  it('adjusts morale within the supported bounds and emits the effective change', () => {
    const state = createState();
    const initial = {
      ...state,
      sides: {
        ...state.sides,
        player: {
          ...state.sides.player,
          morale: { close: 1, ranged: 0, siege: 0 },
        },
      },
    };
    const result = applyBattleAction(initial, {
      type: 'ADJUST_MORALE',
      actor: 'player',
      target: 'player',
      row: 'close',
      delta: 2,
    });

    expect(result.state.sides.player.morale.close).toBe(2);
    expect(initial.sides.player.morale.close).toBe(1);
    expect(result.events).toEqual([
      {
        type: 'morale-changed',
        actor: 'player',
        target: 'player',
        row: 'close',
        delta: 1,
        morale: 2,
      },
    ]);

    const reduced = applyBattleAction(result.state, {
      type: 'ADJUST_MORALE',
      actor: 'player',
      target: 'player',
      row: 'close',
      delta: -8,
    });
    expect(reduced.state.sides.player.morale.close).toBe(-2);
    expect(reduced.events[0]).toMatchObject({
      type: 'morale-changed',
      delta: -4,
      morale: -2,
    });
  });

  it('rejects non-integer morale changes', () => {
    expect(() =>
      applyBattleAction(createState(), {
        type: 'ADJUST_MORALE',
        actor: 'player',
        target: 'ai',
        row: 'ranged',
        delta: 0.5,
      }),
    ).toThrow(BattleActionError);
  });
});
