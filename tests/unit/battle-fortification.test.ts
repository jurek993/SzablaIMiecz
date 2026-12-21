import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  applyBattleAction,
  createBattleState,
  type BattleState,
  type CardInstance,
} from '../../src/game/battle';
import {
  describeArtilleryShotPreview,
  describeFortificationPlay,
  getArtilleryFireStatus,
  getFortificationPlayBlockReason,
} from '../../src/game/battle-queries';
import { validateHistoricalSwapLimits } from '../../src/game/campaign';
import { battleEventsToLog } from '../../src/game/log';
import { previewBattleAction } from '../../src/game/preview';
import { chooseAiAction } from '../../src/ai/engine-ai';
import { loadBattleState, saveBattleState } from '../../src/save/campaign-save';
import { renderBattleScreen } from '../../src/ui/battle-screen';

const inst = (uid: string, definitionId: string, extra?: Partial<CardInstance>): CardInstance => ({
  uid,
  definitionId,
  damage: 0,
  bonus: 0,
  ...extra,
});

function baseState(overrides?: Partial<BattleState>): BattleState {
  const base = createBattleState({
    seed: 77,
    terrainId: 'plain',
    player: { factionId: 'poland', leaderId: 'pl_l1' },
    ai: { factionId: 'france', leaderId: 'fr_l1' },
  });
  return { ...base, ...overrides };
}

class MemoryStorage {
  private readonly values = new Map<string, string>();
  getItem(key: string): string | null { return this.values.get(key) ?? null; }
  setItem(key: string, value: string): void { this.values.set(key, value); }
}

describe('fortification rules & interception', () => {
  it('intercepts artillery shot without excess damage passing to unit, and hits full strength when hero is behind wall', () => {
    const base = baseState();
    const state: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          powder: 2,
          board: {
            ...base.sides.player.board,
            close: [inst('p-close', 'pl_szlachcic')],
            siege: [inst('p-gun', 'hist_pl_dziala_koronne', { charges: 2 })],
          },
        },
        ai: {
          ...base.sides.ai,
          fortification: {
            uid: 'ai-fort',
            definitionId: 'hist_nt_tabor_wojenny',
            defense: 2,
            maxDefense: 4,
            playedRound: 1,
          },
          board: {
            ...base.sides.ai.board,
            close: [inst('ai-hero', 'fr_dartagnan')],
          },
        },
      },
    };

    // Shot damage is 4 (3 + 1 close support); hero behind wall takes NO hero -1 reduction -> wall takes full 4, drops 2 -> 0, hero untouched!
    const preview = describeArtilleryShotPreview(state, 'player', 'p-gun', {
      row: 'close',
      cardUid: 'ai-hero',
    });
    expect(preview.intercepted).toBe(true);
    expect(preview.fortificationFalls).toBe(true);
    expect(preview.text).toContain('Strzał trafi w Tabor wojenny: Obrona 2 → 0');
    expect(preview.text).toContain('nietknięta');
    expect(preview.text).toContain('Umocnienie padnie, nadmiar nie przechodzi');

    const result = applyBattleAction(state, {
      type: 'FIRE_ARTILLERY',
      actor: 'player',
      sourceCardUid: 'p-gun',
      target: 'ai',
      row: 'close',
      cardUid: 'ai-hero',
    });
    expect(result.state.sides.ai.fortification).toBeNull();
    expect(result.state.sides.ai.fortificationDestroyed).toBe(true);
    expect(result.state.sides.ai.board.close[0]?.damage).toBe(0);
    expect(result.state.sides.ai.grave.some((c) => c.uid === 'ai-fort')).toBe(true);

    const log = battleEventsToLog(result.events, result.state).map((e) => e.text);
    expect(log).toContain('Tabor wojenny przechwytuje 4 obrażeń, Obrona 0/4.');
    expect(log).toContain('Tabor wojenny pada.');
  });

  it('intercepts area-of-effect row damage once, and passes full damage to units if defense is below AoE amount', () => {
    const base = baseState();
    const withHighWall: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        ai: {
          ...base.sides.ai,
          fortification: {
            uid: 'ai-fort',
            definitionId: 'hist_pl_jasna_gora',
            defense: 5,
            maxDefense: 6,
            playedRound: 1,
          },
          board: {
            ...base.sides.ai.board,
            ranged: [inst('u1', 'fr_strzelec_gwardii'), inst('u2', 'fr_muszkieter_krolewski')],
          },
        },
      },
    };

    const absorbed = applyBattleAction(withHighWall, {
      type: 'DEAL_ROW_DAMAGE',
      actor: 'player',
      target: 'ai',
      row: 'ranged',
      cardUids: ['u1', 'u2'],
      amount: 2,
      source: 'ranged',
    });
    expect(absorbed.state.sides.ai.fortification?.defense).toBe(3);
    expect(absorbed.state.sides.ai.board.ranged.map((c) => c.damage)).toEqual([0, 0]);

    const withLowWall: BattleState = {
      ...withHighWall,
      sides: {
        ...withHighWall.sides,
        ai: {
          ...withHighWall.sides.ai,
          fortification: {
            uid: 'ai-fort',
            definitionId: 'hist_nt_tabor_wojenny',
            defense: 1,
            maxDefense: 4,
            playedRound: 1,
          },
        },
      },
    };
    const broken = applyBattleAction(withLowWall, {
      type: 'DEAL_ROW_DAMAGE',
      actor: 'player',
      target: 'ai',
      row: 'ranged',
      cardUids: ['u1', 'u2'],
      amount: 2,
      source: 'ranged',
    });
    expect(broken.state.sides.ai.fortification).toBeNull();
    expect(broken.state.sides.ai.fortificationDestroyed).toBe(true);
    expect(broken.state.sides.ai.board.ranged.map((c) => c.damage)).toEqual([2, 2]);
  });

  it('does NOT intercept weather (including seasonal damage), Scorch, capture, morale, or powder loss', () => {
    const base = baseState({ season: 'winter' });
    const state: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          hand: [
            inst('frost', 'sp_frost'),
            inst('scorch', 'sp_scorch'),
            inst('gold', 'es_azteckie_zloto'),
          ],
        },
        ai: {
          ...base.sides.ai,
          fortification: {
            uid: 'ai-fort',
            definitionId: 'hist_pl_jasna_gora',
            defense: 6,
            maxDefense: 6,
            playedRound: 1,
          },
          board: {
            ...base.sides.ai.board,
            close: [inst('ai-c1', 'pl_hetman')],
            ranged: [inst('ai-r1', 'fr_strzelec_gwardii')],
          },
        },
      },
    };

    // Seasonal winter frost deals 2 dmg to enemy close row, bypassing fortification
    const afterFrost = applyBattleAction(state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'frost',
      row: 'close',
    });
    expect(afterFrost.state.sides.ai.fortification?.defense).toBe(6);
    expect(afterFrost.state.sides.ai.board.close[0]?.damage).toBe(2);

    // Scorch destroys strongest unit bypassing fortification
    const afterScorch = applyBattleAction(state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'scorch',
      row: 'close',
    });
    expect(afterScorch.state.sides.ai.fortification?.defense).toBe(6);
    expect(afterScorch.state.sides.ai.board.close).toHaveLength(0);

    // Aztec gold captures ranged unit bypassing fortification
    const afterCapture = applyBattleAction(state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'gold',
      row: 'ranged',
      targetCardUid: 'ai-r1',
    });
    expect(afterCapture.state.sides.ai.fortification?.defense).toBe(6);
    expect(afterCapture.state.sides.player.board.ranged.some((c) => c.uid === 'ai-r1')).toBe(true);

    // Morale change bypasses fortification
    const afterMorale = applyBattleAction(state, {
      type: 'ADJUST_MORALE',
      actor: 'player',
      target: 'ai',
      row: 'close',
      delta: -1,
    });
    expect(afterMorale.state.sides.ai.fortification?.defense).toBe(6);
    expect(afterMorale.state.sides.ai.morale.close).toBe(-1);
  });

  it('allows only Spanish Tercio w szyku to intercept melee effects targeting close row', () => {
    const base = baseState();
    const withJasna: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        ai: {
          ...base.sides.ai,
          fortification: {
            uid: 'f1',
            definitionId: 'hist_pl_jasna_gora',
            defense: 6,
            maxDefense: 6,
            playedRound: 1,
          },
          board: { ...base.sides.ai.board, close: [inst('u1', 'fr_dragon_gwardii')] },
        },
      },
    };
    const meleeVsJasna = applyBattleAction(withJasna, {
      type: 'DEAL_DAMAGE',
      actor: 'player',
      target: 'ai',
      row: 'close',
      cardUid: 'u1',
      amount: 2,
      source: 'melee',
    });
    expect(meleeVsJasna.state.sides.ai.fortification?.defense).toBe(6);
    expect(meleeVsJasna.state.sides.ai.board.close[0]?.damage).toBe(2);

    const withTercio: BattleState = {
      ...withJasna,
      sides: {
        ...withJasna.sides,
        ai: {
          ...withJasna.sides.ai,
          fortification: {
            uid: 'f2',
            definitionId: 'hist_es_tercio_szyk',
            defense: 5,
            maxDefense: 5,
            playedRound: 1,
          },
        },
      },
    };
    const meleeVsTercio = applyBattleAction(withTercio, {
      type: 'DEAL_DAMAGE',
      actor: 'player',
      target: 'ai',
      row: 'close',
      cardUid: 'u1',
      amount: 2,
      source: 'melee',
    });
    expect(meleeVsTercio.state.sides.ai.fortification?.defense).toBe(3);
    expect(meleeVsTercio.state.sides.ai.board.close[0]?.damage).toBe(0);
  });

  it('enforces max 1 fortification in deck and max 1 active/per battle with Polish block reasons', () => {
    expect(
      validateHistoricalSwapLimits('poland', {
        faction: ['hist_pl_jasna_gora'],
        neutral: ['hist_nt_tabor_wojenny'],
      }),
    ).toMatchObject({ valid: false, violation: 'fortification_total' });

    const base = baseState();
    const state: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          hand: [inst('f1', 'hist_pl_jasna_gora'), inst('f2', 'hist_nt_tabor_wojenny')],
        },
      },
    };
    const played = applyBattleAction(state, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'f1',
      row: 'close',
    });
    const fortDef = CARD_DEFINITIONS.find((c) => c.id === 'hist_nt_tabor_wojenny')!;
    expect(getFortificationPlayBlockReason(played.state, 'player', fortDef)).toBe('Umocnienie już stoi');

    const activePlayerState: BattleState = {
      ...played.state,
      phase: 'PLAYER_TURN',
      activePlayer: 'player',
    };
    expect(() =>
      applyBattleAction(activePlayerState, {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'f2',
        row: 'close',
      }),
    ).toThrow('Umocnienie już stoi');

    const destroyedState: BattleState = {
      ...activePlayerState,
      sides: {
        ...activePlayerState.sides,
        player: {
          ...activePlayerState.sides.player,
          fortification: null,
          fortificationDestroyed: true,
        },
      },
    };
    expect(getFortificationPlayBlockReason(destroyedState, 'player', fortDef)).toBe(
      'Umocnienie zniszczone w tej bitwie',
    );
    expect(() =>
      applyBattleAction(destroyedState, {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'f2',
        row: 'close',
      }),
    ).toThrow('Umocnienie zniszczone w tej bitwie');
  });

  it('persists across rounds without regenerating except Linie Vaubana from next round up to 4', () => {
    const base = baseState();
    const roundEndState: BattleState = {
      ...base,
      round: 1,
      phase: 'ROUND_END',
      activePlayer: null,
      roundResult: { round: 1, scores: { player: 5, ai: 2 }, winner: 'player' },
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          fortification: {
            uid: 'vauban',
            definitionId: 'hist_fr_linie_vaubana',
            defense: 2,
            maxDefense: 4,
            playedRound: 1,
          },
        },
        ai: {
          ...base.sides.ai,
          fortification: {
            uid: 'jasna',
            definitionId: 'hist_pl_jasna_gora',
            defense: 3,
            maxDefense: 6,
            playedRound: 1,
          },
        },
      },
    };
    const r2 = applyBattleAction(roundEndState, { type: 'START_NEXT_ROUND' });
    expect(r2.state.sides.player.fortification?.defense).toBe(3);
    expect(r2.state.sides.ai.fortification?.defense).toBe(3);
    const log = battleEventsToLog(r2.events, r2.state).map((e) => e.text);
    expect(log).toContain('Linie Vaubana odzyskują 1 Obrony, 3/4.');

    // At cap 4 it does not exceed 4
    const atCap: BattleState = {
      ...roundEndState,
      round: 2,
      sides: {
        ...roundEndState.sides,
        player: {
          ...roundEndState.sides.player,
          fortification: {
            uid: 'vauban',
            definitionId: 'hist_fr_linie_vaubana',
            defense: 4,
            maxDefense: 4,
            playedRound: 1,
          },
        },
      },
    };
    const r3 = applyBattleAction(atCap, { type: 'START_NEXT_ROUND' });
    expect(r3.state.sides.player.fortification?.defense).toBe(4);
    expect(r3.events.some((e) => e.type === 'fortification-regenerated')).toBe(false);
  });

  it('triggers Jasna Góra +1 close morale, Tabor wojenny +1 powder with cap warning, and Tabor janczarski retaliation with tie-break & enemy wall', () => {
    // 1. Jasna Góra morale +1 on destroy
    const base = baseState();
    const jasnaState: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          powder: 2,
          board: { ...base.sides.player.board, siege: [inst('gun', 'hist_es_dziala_mediolanu', { charges: 2 })] },
        },
        ai: {
          ...base.sides.ai,
          fortification: { uid: 'jg', definitionId: 'hist_pl_jasna_gora', defense: 4, maxDefense: 6, playedRound: 1 },
        },
      },
    };
    const jasnaDestroyed = applyBattleAction(jasnaState, {
      type: 'FIRE_ARTILLERY',
      actor: 'player',
      sourceCardUid: 'gun',
      target: 'ai',
      targetFortification: true,
    });
    expect(jasnaDestroyed.state.sides.ai.morale.close).toBe(1);

    // 2. Tabor wojenny +1 powder & overflow warning
    const taborDef = CARD_DEFINITIONS.find((c) => c.id === 'hist_nt_tabor_wojenny')!;
    const cappedPowderState: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: { ...base.sides.player, powder: 3, hand: [inst('tw', 'hist_nt_tabor_wojenny')] },
      },
    };
    expect(describeFortificationPlay(cappedPowderState, 'player', taborDef)?.powderOverflow).toBe(true);
    const playedTw = applyBattleAction(cappedPowderState, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'tw',
      row: 'close',
    });
    expect(playedTw.state.sides.player.powder).toBe(3);
    expect(playedTw.events.some((e) => e.type === 'powder-changed' && e.overflow)).toBe(true);

    // 3. Tabor janczarski retaliation: tie-break -> player chooses, passes through player's own wall!
    const taborState: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          powder: 2,
          fortification: { uid: 'p-wall', definitionId: 'hist_nt_tabor_wojenny', defense: 3, maxDefense: 4, playedRound: 1 },
          board: {
            ...base.sides.player.board,
            close: [inst('p-c1', 'pl_szlachcic'), inst('p-c2', 'pl_szlachcic')],
            siege: [inst('gun', 'hist_es_dziala_mediolanu', { charges: 2 })],
          },
        },
        ai: {
          ...base.sides.ai,
          fortification: { uid: 'tj', definitionId: 'hist_os_tabor_janczarski', defense: 3, maxDefense: 5, playedRound: 1 },
        },
      },
    };
    const pendingTie = applyBattleAction(taborState, {
      type: 'FIRE_ARTILLERY',
      actor: 'player',
      sourceCardUid: 'gun',
      target: 'ai',
      targetFortification: true,
    });
    expect(pendingTie.state.pendingFortificationRetaliation?.candidateUids).toEqual(['p-c1', 'p-c2']);

    // AI tie-breaker picks leftmost candidate
    const aiStateForTie: BattleState = {
      ...pendingTie.state,
      phase: 'AI_TURN',
      activePlayer: 'ai',
      pendingFortificationRetaliation: {
        ...pendingTie.state.pendingFortificationRetaliation!,
        chooser: 'ai',
      },
    };
    expect(chooseAiAction(aiStateForTie, 'ai')).toEqual({
      type: 'RESOLVE_FORTIFICATION_RETALIATION',
      actor: 'ai',
      targetCardUid: 'p-c1',
    });

    // Resolving retaliation hits player's fortification (3 -> 1) and leaves close unit untouched
    const resolvedTie = applyBattleAction(pendingTie.state, {
      type: 'RESOLVE_FORTIFICATION_RETALIATION',
      actor: 'player',
      targetCardUid: 'p-c2',
    });
    expect(resolvedTie.state.sides.player.fortification?.defense).toBe(1);
    expect(resolvedTie.state.sides.player.board.close[1]?.damage).toBe(0);

    // 4. Tabor janczarski with no enemy close row -> retaliation missed logged
    const noCloseState: BattleState = {
      ...taborState,
      sides: {
        ...taborState.sides,
        player: { ...taborState.sides.player, board: { ...taborState.sides.player.board, close: [] } },
      },
    };
    const missed = applyBattleAction(noCloseState, {
      type: 'FIRE_ARTILLERY',
      actor: 'player',
      sourceCardUid: 'gun',
      target: 'ai',
      targetFortification: true,
    });
    const missedLog = battleEventsToLog(missed.events, missed.state).map((e) => e.text);
    expect(missedLog).toContain('Tabor janczarski: brak wrogiej Walki Wręcz — odwet przepada.');
  });

  it('targets fortification slot directly and preview matches actual result', () => {
    const base = baseState();
    const state: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          powder: 2,
          board: { ...base.sides.player.board, siege: [inst('gun', 'hist_fr_bateria_krolewska', { charges: 3 })] },
        },
        ai: {
          ...base.sides.ai,
          fortification: { uid: 'f1', definitionId: 'hist_pl_jasna_gora', defense: 6, maxDefense: 6, playedRound: 1 },
        },
      },
    };
    const status = getArtilleryFireStatus(state, 'player', 'gun');
    expect(status.canFire).toBe(true);
    expect(status.fortificationTarget?.defense).toBe(6);

    const previewSummary = describeArtilleryShotPreview(state, 'player', 'gun', { targetFortification: true });
    expect(previewSummary.text).toBe('Obrona 6 → 3');

    const action = {
      type: 'FIRE_ARTILLERY' as const,
      actor: 'player' as const,
      sourceCardUid: 'gun',
      target: 'ai' as const,
      targetFortification: true,
    };
    const preview = previewBattleAction(state, action);
    const actual = applyBattleAction(state, action);
    expect(actual.state.sides.ai.fortification?.defense).toBe(preview.state.sides.ai.fortification?.defense);
    expect(actual.state.sides.ai.fortification?.defense).toBe(3);
  });

  it('persists fortification defense & destroyed flag across save/reload and migrates legacy saves', () => {
    const storage = new MemoryStorage();
    const base = baseState();
    const withFort: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          fortification: { uid: 'jg', definitionId: 'hist_pl_jasna_gora', defense: 2, maxDefense: 6, playedRound: 1 },
        },
        ai: {
          ...base.sides.ai,
          fortification: null,
          fortificationDestroyed: true,
        },
      },
    };
    saveBattleState(storage, withFort);
    const reloaded = loadBattleState(storage);
    expect(reloaded?.sides.player.fortification).toEqual({
      uid: 'jg',
      definitionId: 'hist_pl_jasna_gora',
      defense: 2,
      maxDefense: 6,
      playedRound: 1,
    });
    expect(reloaded?.sides.ai.fortificationDestroyed).toBe(true);

    // Legacy battle save missing fortification fields
    const legacy = JSON.parse(JSON.stringify(base));
    delete legacy.sides.player.fortification;
    delete legacy.sides.player.fortificationDestroyed;
    delete legacy.pendingFortificationRetaliation;
    storage.setItem('szabla-i-muszkiet.battle', JSON.stringify(legacy));
    const migrated = loadBattleState(storage);
    expect(migrated?.sides.player.fortification).toBeNull();
    expect(migrated?.sides.player.fortificationDestroyed).toBe(false);
    expect(migrated?.pendingFortificationRetaliation).toBeNull();
  });

  it('renders fortification HUD slot for Defense 0..6 (empty, active stages, destroyed)', () => {
    const base = baseState();
    const emptyHtml = renderBattleScreen(base);
    expect(emptyHtml).toContain('data-fort-state="empty"');
    expect(emptyHtml).toContain('Umocnienie');
    expect(emptyHtml).not.toContain('fortification-dome');

    for (let defense = 1; defense <= 6; defense++) {
      const state: BattleState = {
        ...base,
        sides: {
          ...base.sides,
          player: {
            ...base.sides.player,
            fortification: {
              uid: 'jg',
              definitionId: 'hist_pl_jasna_gora',
              defense,
              maxDefense: 6,
              playedRound: 1,
            },
          },
        },
      };
      const html = renderBattleScreen(state);
      expect(html).toContain(`${defense}/6`);
      expect(html).toContain('fortification-dome');
      const expectedStage =
        defense === 1 ? 'fort-stage-critical' : defense <= 3 ? 'fort-stage-damaged' : 'fort-stage-intact';
      expect(html).toContain(expectedStage);
    }

    const destroyedState: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          fortification: null,
          fortificationDestroyed: true,
          grave: [inst('jg', 'hist_pl_jasna_gora')],
        },
      },
    };
    const destroyedHtml = renderBattleScreen(destroyedState);
    expect(destroyedHtml).toContain('data-fort-state="destroyed"');
    expect(destroyedHtml).toContain('Zniszczone');
    expect(destroyedHtml).toContain('0/6');
  });
});
