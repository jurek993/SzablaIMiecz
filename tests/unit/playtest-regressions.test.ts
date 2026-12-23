import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  applyBattleAction,
  BattleActionError,
  createBattleState,
  type BattleState,
  type CardInstance,
} from '../../src/game/battle';
import { createBattleView } from '../../src/game/battle-view';
import {
  formatBattleActionError,
  getAutoRoundEndAction,
  renderBattleScreen,
} from '../../src/ui/battle-screen';
import {
  describeEngineTargetPreview,
  resolveBoardTargetingContext,
} from '../../src/ui/battle-targeting';

const inst = (
  uid: string,
  definitionId: string,
  extra: Partial<CardInstance> = {},
): CardInstance => ({
  uid,
  definitionId,
  damage: 0,
  bonus: 0,
  ...extra,
});

describe('playtest regressions', () => {
  it('allows Ksiądz graveyard selection during Salwa, resurrects chosen Husaria, and uses Polish errors', () => {
    const base = createBattleState({
      seed: 2026,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [inst('p-ksiadz', 'pl_ksiadz')],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const round2Salwa: BattleState = {
      ...base,
      round: 2,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          activeOrder: 'salwa',
          orderTriggered: false,
          grave: [inst('p-husaria', 'pl_husaria')],
        },
        ai: {
          ...base.sides.ai,
          board: {
            ...base.sides.ai.board,
            close: [
              inst('e-1', 'fr_halabardnik_kardynala'),
              inst('e-2', 'fr_muszkieter_krolewski'),
            ],
          },
        },
      },
    };

    const view = createBattleView(round2Salwa, 'player');
    // Step 1: selecting Ksiądz opens graveyard choice (not blocked by Salwa)
    const graveCtx = resolveBoardTargetingContext(
      view,
      'p-ksiadz',
      { row: 'ranged' },
      null,
    );
    expect(graveCtx.mode).toBe('medic-grave');

    // Step 2: after picking Husaria from graveyard, transitions to Salwa target selection
    const salwaCtx = resolveBoardTargetingContext(
      view,
      'p-ksiadz',
      { row: 'ranged', targetCardUid: 'p-husaria' },
      null,
    );
    expect(salwaCtx.mode).toBe('salwa-unit');
    expect(salwaCtx.legalCardUids.has('e-1')).toBe(true);
    expect(salwaCtx.legalCardUids.has('e-2')).toBe(true);

    // Step 3: selecting Salwa target produces preview and enables confirm
    const salwaSelectedCtx = resolveBoardTargetingContext(
      view,
      'p-ksiadz',
      { row: 'ranged', targetCardUid: 'p-husaria', salwaTargetUid: 'e-1' },
      null,
    );
    expect(salwaSelectedCtx.canConfirm).toBe(true);
    expect(salwaSelectedCtx.selectedPreview).not.toBeNull();

    // Executing resurrects Husaria and fires Salwa
    const played = applyBattleAction(round2Salwa, {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'p-ksiadz',
      row: 'ranged',
      targetCardUid: 'p-husaria',
      salwaTargetUid: 'e-1',
    });
    expect(
      played.state.sides.player.board.close.some((c) => c.uid === 'p-husaria'),
    ).toBe(true);
    expect(
      played.state.sides.ai.board.close.find((c) => c.uid === 'e-1')?.damage,
    ).toBe(2);

    // Missing Salwa target throws Polish error message
    expect(() =>
      applyBattleAction(round2Salwa, {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'p-ksiadz',
        row: 'ranged',
        targetCardUid: 'p-husaria',
      }),
    ).toThrow('Salwa wymaga wskazania celu przeciwnika.');

    // UI error formatter never leaks English engine error strings
    const formatted = formatBattleActionError(
      new BattleActionError('INVALID_ORDER_TARGET', 'English fallback'),
    );
    expect(formatted).toBe('Salwa wymaga wskazania celu przeciwnika.');
  });

  it('shows fortification interception preview and confirm for Armaty Rzeczypospolitej (with and without Salwa) and avoids duplicate fortification preview lines', () => {
    const base = createBattleState({
      seed: 3030,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [inst('p-armaty', 'pl_armaty_rzeczypospolitej')],
      },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });
    const state: BattleState = {
      ...base,
      sides: {
        ...base.sides,
        player: {
          ...base.sides.player,
          powder: 2,
          board: {
            ...base.sides.player.board,
            siege: [inst('p-dziala', 'hist_pl_dziala_koronne', { charges: 2 })],
          },
        },
        ai: {
          ...base.sides.ai,
          fortification: {
            uid: 'ai-fort',
            definitionId: 'hist_fr_linie_vaubana',
            defense: 4,
            maxDefense: 4,
            playedRound: 1,
          },
          board: {
            ...base.sides.ai.board,
            close: [
              inst('e-1', 'fr_halabardnik_kardynala'),
              inst('e-2', 'fr_muszkieter_krolewski'),
            ],
          },
        },
      },
    };

    const view = createBattleView(state, 'player');
    const targeting = resolveBoardTargetingContext(
      view,
      'p-armaty',
      { row: 'siege', targetCardUid: 'e-1' },
      null,
    );
    expect(targeting.mode).toBe('card-unit');
    expect(targeting.canConfirm).toBe(true);
    expect(targeting.selectedPreview?.intercepted).toBe(true);
    expect(targeting.selectedPreview?.interceptionWarning).toContain(
      'Linie Vaubana',
    );
    expect(targeting.prompt).toContain('mur przechwytuje');

    // Also works when Salwa is active (preview does not silently fail)
    const salwaView = createBattleView(
      {
        ...state,
        sides: {
          ...state.sides,
          player: {
            ...state.sides.player,
            activeOrder: 'salwa',
            orderTriggered: false,
          },
        },
      },
      'player',
    );
    const salwaTargeting = resolveBoardTargetingContext(
      salwaView,
      'p-armaty',
      { row: 'siege' },
      null,
    );
    expect(salwaTargeting.mode).toBe('card-unit');
    expect(salwaTargeting.cardPreviews.get('e-1')?.intercepted).toBe(true);

    // Bug 6: direct artillery fortification preview does not duplicate shortText in lines
    const fortPreview = describeEngineTargetPreview(
      view,
      {
        type: 'FIRE_ARTILLERY',
        actor: 'player',
        sourceCardUid: 'p-dziala',
        target: 'ai',
        targetFortification: true,
      },
      { kind: 'fortification', side: 'ai' },
      { powderCost: 1 },
    );
    expect(fortPreview.shortText).toContain('Obrona 4 →');
    expect(fortPreview.lines).not.toContain(fortPreview.shortText);
    expect(fortPreview.lines).toContain('Koszt Prochu: -1');
  });

  it('aligns all medic card descriptions and glossary with graveyard selection', () => {
    const medicNames = [
      'Ksiądz',
      'Medyk Gwardii',
      'Kapelan Tercio',
      'Hekim Sułtański',
      'Obozowy Znachor',
    ];
    for (const name of medicNames) {
      const def = CARD_DEFINITIONS.find((c) => c.name === name);
      expect(def, `Missing medic card ${name}`).toBeDefined();
      expect(def?.ability).toBe('medic');
      expect(def?.desc).toContain('Wybierz kartę z cmentarza do wskrzeszenia');
      expect(def?.desc).not.toMatch(/automatycznie|najsilniejsz/i);
    }

    const glossary = readFileSync(
      resolve(process.cwd(), 'docs/glossary.md'),
      'utf8',
    );
    expect(glossary).toContain('**Medyk**');
    expect(glossary).toContain('wybrać kartę z własnego cmentarza do wskrzeszenia');
  });

  it('matches Recon screen header with graveyard, type tiebreak, and coin return rules', () => {
    const state = createBattleState({
      seed: 4040,
      terrainId: 'plain',
      recon: true,
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [inst('p1', 'pl_husaria')],
      },
      ai: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand: [inst('a1', 'fr_muszkieter_krolewski')],
      },
    });
    const html = renderBattleScreen(state);
    expect(html).toContain('Walka Wręcz &gt; Dystans &gt; Oblężenie &gt; specjalna');
    expect(html).toContain('obie karty trafią na cmentarz');
    expect(html).toContain('rzut monetą i obie karty wracają na rękę');
  });

  it('enforces exact explosion damage values and descriptions for all 5 logistics cards', () => {
    const expected: ReadonlyArray<{
      id: string;
      damage: number;
      resetsFire?: boolean;
    }> = [
      { id: 'hist_pl_wozy_amunicyjne', damage: 2 },
      { id: 'hist_fr_konwoj_prochowy', damage: 1 },
      { id: 'hist_es_magazyn_antwerpia', damage: 3 },
      { id: 'hist_os_cebeci', damage: 2, resetsFire: true },
      { id: 'hist_nt_woz_beczki_prochu', damage: 2 },
    ];

    for (const spec of expected) {
      const def = CARD_DEFINITIONS.find((c) => c.id === spec.id);
      expect(def).toBeDefined();
      expect(def?.explosionDamage).toBe(spec.damage);
      expect(def?.desc).toContain(`${spec.damage} obrażen`);

      const base = createBattleState({
        seed: 5050,
        terrainId: 'plain',
        player: { factionId: 'poland', leaderId: 'pl_l1' },
        ai: { factionId: 'france', leaderId: 'fr_l1' },
      });
      const populated: BattleState = {
        ...base,
        sides: {
          ...base.sides,
          player: {
            ...base.sides.player,
            fireTokens: 2,
            board: {
              ...base.sides.player.board,
              siege: [
                inst('wagon', spec.id),
                inst('ally', 'pl_armaty_rzeczypospolitej'),
              ],
            },
          },
        },
      };
      const exploded = applyBattleAction(populated, {
        type: 'DEAL_DAMAGE',
        actor: 'player',
        target: 'player',
        row: 'siege',
        cardUid: 'wagon',
        amount: def!.str,
      });
      expect(
        exploded.state.sides.player.board.siege.find((c) => c.uid === 'ally')
          ?.damage,
      ).toBe(spec.damage);
      if (spec.resetsFire) {
        expect(exploded.state.sides.player.fireTokens).toBe(0);
      } else {
        expect(exploded.state.sides.player.fireTokens).toBe(2);
      }
    }
  });

  it('removes the round resolution button and auto-ends rounds under all three end conditions', () => {
    const base = createBattleState({
      seed: 6060,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [inst('p1', 'pl_husaria')],
      },
      ai: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand: [inst('a1', 'fr_muszkieter_krolewski')],
      },
    });

    // Condition 1: both sides pass -> ROUND_PENDING -> auto END_ROUND -> ROUND_END -> auto START_NEXT_ROUND
    const pPass = applyBattleAction(base, { type: 'PASS', actor: 'player' }).state;
    const bothPassed = applyBattleAction(pPass, { type: 'PASS', actor: 'ai' }).state;
    expect(bothPassed.phase).toBe('ROUND_PENDING');
    const pendingHtml = renderBattleScreen(bothPassed);
    expect(pendingHtml).not.toContain('Rozstrzygnij rundę');
    expect(pendingHtml).not.toContain('data-action="end-round"');
    expect(
      getAutoRoundEndAction(createBattleView(bothPassed, 'player')),
    ).toEqual({ action: { type: 'END_ROUND' }, delayMs: 220 });

    const ended = applyBattleAction(bothPassed, { type: 'END_ROUND' }).state;
    expect(ended.phase).toBe('ROUND_END');
    const endedHtml = renderBattleScreen(ended);
    expect(endedHtml).not.toContain('Następna runda');
    expect(endedHtml).not.toContain('data-action="start-next-round"');
    expect(
      getAutoRoundEndAction(createBattleView(ended, 'player')),
    ).toEqual({ action: { type: 'START_NEXT_ROUND' }, delayMs: 1200 });

    // Condition 2: both sides run out of cards in hand -> auto PASS -> auto PASS -> ROUND_PENDING
    const bothEmpty: BattleState = {
      ...base,
      phase: 'PLAYER_TURN',
      activePlayer: 'player',
      sides: {
        ...base.sides,
        player: { ...base.sides.player, hand: [] },
        ai: { ...base.sides.ai, hand: [] },
      },
    };
    const auto1 = getAutoRoundEndAction(createBattleView(bothEmpty, 'player'));
    expect(auto1?.action).toEqual({ type: 'PASS', actor: 'player' });
    const afterAuto1 = applyBattleAction(bothEmpty, auto1!.action).state;
    const auto2 = getAutoRoundEndAction(createBattleView(afterAuto1, 'player'));
    expect(auto2?.action).toEqual({ type: 'PASS', actor: 'ai' });
    const afterAuto2 = applyBattleAction(afterAuto1, auto2!.action).state;
    expect(afterAuto2.phase).toBe('ROUND_PENDING');

    // Condition 3: one side passed and the other has 0 cards -> auto PASS -> ROUND_PENDING
    const aiPassedPlayerEmpty: BattleState = {
      ...base,
      phase: 'PLAYER_TURN',
      activePlayer: 'player',
      sides: {
        ...base.sides,
        player: { ...base.sides.player, hand: [], passed: false },
        ai: { ...base.sides.ai, passed: true },
      },
    };
    const auto3 = getAutoRoundEndAction(
      createBattleView(aiPassedPlayerEmpty, 'player'),
    );
    expect(auto3?.action).toEqual({ type: 'PASS', actor: 'player' });
    const afterAuto3 = applyBattleAction(aiPassedPlayerEmpty, auto3!.action).state;
    expect(afterAuto3.phase).toBe('ROUND_PENDING');
  });
});
