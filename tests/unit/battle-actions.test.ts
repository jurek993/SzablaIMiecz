import { describe, expect, it } from 'vitest';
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
});
