import { describe, expect, it } from 'vitest';
import { applyBattleAction, createBattleState } from '../../src/game/battle';

const instance = (uid: string, definitionId: string, damage = 0) => ({ uid, definitionId, damage, bonus: 0 });
function state(id: string, terrainId = 'plain', powder = 1, fireTokens = 0) {
  const base = createBattleState({ seed: 8, terrainId,
    player: { factionId: 'poland', leaderId: 'pl_l1', hand: [instance('wagon', id)] },
    ai: { factionId: 'france', leaderId: 'fr_l1' },
  });
  return { ...base, sides: { ...base.sides, player: { ...base.sides.player, powder, fireTokens } } };
}

describe('logistics cards', () => {
  it('adds powder once, caps at three and adds the Polish plain bonus', () => {
    for (const [terrain, powder, expected] of [['plain', 1, 3], ['forest', 1, 2], ['plain', 3, 3]] as const) {
      const current = state('hist_pl_wozy_amunicyjne', terrain, powder);
      const result = applyBattleAction(current, { type: 'PLAY_CARD', actor: 'player', cardUid: 'wagon', row: 'siege' });
      expect(result.state.sides.player.powder).toBe(expected);
      expect(result.events.filter((event) => event.type === 'powder-changed')).toHaveLength(1);
    }
  });

  it('gives Antwerp two powder and siege morale loss at the cap', () => {
    const result = applyBattleAction(state('hist_es_magazyn_antwerpia', 'plain', 3), { type: 'PLAY_CARD', actor: 'player', cardUid: 'wagon', row: 'siege' });
    expect(result.state.sides.player.powder).toBe(3);
    expect(result.state.sides.player.morale.siege).toBe(-1);
    expect(result.events.some((event) => event.type === 'powder-changed' && event.overflow)).toBe(true);
  });

  it('does not emit fire-changed when fire tokens are already capped at three', () => {
    const result = applyBattleAction(state('hist_os_cebeci', 'plain', 1, 3), {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'wagon',
      row: 'siege',
    });
    expect(result.state.sides.player.fireTokens).toBe(3);
    expect(result.events.filter((event) => event.type === 'fire-changed')).toHaveLength(0);
  });

  it('adds Cebeci fire up to three and explodes through shared damage without chaining', () => {
    const base = state('hist_os_cebeci', 'plain', 1, 3);
    const populated = { ...base, sides: {
      ...base.sides,
      player: { ...base.sides.player, board: { ...base.sides.player.board, siege: [instance('wagon', 'hist_os_cebeci'), instance('friend', 'hist_os_cebeci', 1)] } },
    } };
    const result = applyBattleAction(populated, { type: 'DEAL_DAMAGE', actor: 'player', target: 'player', row: 'siege', cardUid: 'wagon', amount: 3 });
    expect(result.state.sides.player.board.siege.find((item) => item.uid === 'friend')).toBeUndefined();
    expect(result.events.filter((event) => event.type === 'logistics-exploded')).toHaveLength(1);
    expect(result.state.sides.player.fireTokens).toBe(0);
  });

  it('lets a targeted artillery shot detonate a wagon and damage its adjacent owner unit only', () => {
    const base = state('hist_nt_woz_beczki_prochu', 'plain', 2);
    const current = { ...base, sides: {
      ...base.sides,
      player: { ...base.sides.player, hand: [], board: { ...base.sides.player.board, siege: [{ ...instance('gun', 'hist_pl_dziala_koronne'), charges: 2 }] } },
      ai: { ...base.sides.ai, board: { ...base.sides.ai.board, siege: [instance('wagon-target', 'hist_nt_woz_beczki_prochu'), instance('adjacent', 'os_janczar')] } },
    } };
    const result = applyBattleAction(current, { type: 'FIRE_ARTILLERY', actor: 'player', sourceCardUid: 'gun', target: 'ai', row: 'siege', cardUid: 'wagon-target' });
    expect(result.state.sides.ai.board.siege.find((item) => item.uid === 'wagon-target')).toBeUndefined();
    expect(result.state.sides.ai.board.siege.find((item) => item.uid === 'adjacent')?.damage).toBe(2);
    expect(result.state.sides.player.board.siege[0]?.damage).toBe(0);
    expect(result.events.some((event) => event.type === 'logistics-exploded' && event.targets.includes('adjacent'))).toBe(true);
  });
});
