import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { chooseAiAction, chooseReconCardUid } from '../../src/ai/engine-ai';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  createBattleState,
  HIDDEN_CARD_UNKNOWN_ID,
  HIDDEN_ORDER_UNKNOWN_ID,
  type ActiveHiddenOrder,
  type BattleAction,
  type BattleState,
  type CardInstance,
} from '../../src/game/battle';
import {
  describeArtilleryShotPreview,
  describeBribePreview,
  describeMercenaryLoyaltyWarnings,
  describeReconPlay,
} from '../../src/game/battle-queries';
import { createStandardBattleState } from '../../src/game/battle-setup';
import { BattleSession } from '../../src/game/battle-session';
import { createBattleView, type BattleView } from '../../src/game/battle-view';
import { previewBattleAction } from '../../src/game/preview';
import { renderBattleScreen } from '../../src/ui/battle-screen';

const inst = (
  uid: string,
  definitionId: string,
  extra?: Partial<CardInstance>,
): CardInstance => ({
  uid,
  definitionId,
  damage: 0,
  bonus: 0,
  ...extra,
});

function collectTsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    return entry.isDirectory()
      ? collectTsFiles(full)
      : entry.name.endsWith('.ts')
        ? [full]
        : [];
  });
}

describe('architectural compile-time & module boundaries', () => {
  it('forbids assigning raw BattleState to branded BattleView without createBattleView', () => {
    const raw: BattleState = createBattleState({
      seed: 1,
      terrainId: 'plain',
      player: { factionId: 'poland', leaderId: 'pl_l1' },
      ai: { factionId: 'france', leaderId: 'fr_l1' },
    });

    const acceptOnlyView = (view: BattleView): BattleView => view;
    // @ts-expect-error Raw BattleState must NEVER be assignable to BattleView
    acceptOnlyView(raw);

    const view = createBattleView(raw, 'player');
    expect(acceptOnlyView(view).sides.ai.hand).toEqual([]);
  });

  it('enforces strict layer separation across src/ui, src/ai, src/game, and src/main.ts', () => {
    const repoSrc = join(process.cwd(), 'src');

    for (const file of collectTsFiles(join(repoSrc, 'ui'))) {
      const code = readFileSync(file, 'utf8');
      expect(code, `${file} must not import applyBattleAction`).not.toMatch(
        /\bapplyBattleAction\b/,
      );
      expect(code, `${file} must not import createBattleState`).not.toMatch(
        /\bcreateBattleState\b/,
      );
      expect(code, `${file} must not import save layer`).not.toMatch(
        /from\s+['"]\.\.\/save\//,
      );
      expect(code, `${file} must not have runtime AI imports`).not.toMatch(
        /^import\s+(?!type\b).*from\s+['"]\.\.\/ai\//m,
      );
    }

    for (const dir of ['game', 'ai'] as const) {
      for (const file of collectTsFiles(join(repoSrc, dir))) {
        const code = readFileSync(file, 'utf8');
        expect(code, `${file} must not import UI`).not.toMatch(
          /from\s+['"]\.\.\/ui\//,
        );
      }
    }

    const mainCode = readFileSync(join(repoSrc, 'main.ts'), 'utf8');
    expect(mainCode).toContain('new BattleSession(');
    expect(mainCode).not.toMatch(/\bapplyBattleAction\b/);
  });

  it('keeps opponent card uids out of both session.events and session.log[].event', () => {
    const raw = createBattleState({
      seed: 9,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [inst('p-u', 'pl_szlachcic')],
      },
      ai: {
        factionId: 'ottoman',
        leaderId: 'os_l1',
        hand: [inst('ai-spy', 'os_szpieg_porty')],
        deck: [inst('ai-secret-draw', 'fr_ludwik_xiii')],
      },
    });
    const session = new BattleSession({
      ...raw,
      phase: 'AI_TURN',
      activePlayer: 'ai',
    });
    const out = session.dispatch({
      type: 'PLAY_CARD',
      actor: 'ai',
      cardUid: 'ai-spy',
      row: 'ranged',
    });
    const drawEvents = out.events.filter((e) => e.type === 'cards-drawn');
    const drawLogEvents = out.log
      .map((e) => e.event)
      .filter((e) => e.type === 'cards-drawn');
    expect(drawEvents.length).toBeGreaterThan(0);
    expect(drawLogEvents.length).toBeGreaterThan(0);
    expect(drawEvents[0]?.cardUids).toContain('__hidden_draw_1__');
    expect(drawLogEvents[0]?.cardUids).toContain('__hidden_draw_1__');

    const wire = JSON.stringify([out.events, out.log.map((e) => e.event)]);
    expect(wire).not.toContain('ai-secret-draw');
    expect(JSON.stringify(out.log.map((e) => e.text))).not.toContain('Ludwik');
  });

  it('encapsulates authoritative state inside BattleSession private #state vault', () => {
    const raw = createBattleState({
      seed: 42,
      terrainId: 'plain',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [inst('p-h', 'pl_husaria')],
        deck: [inst('p-d', 'pl_jan_iii_sobieski')],
      },
      ai: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand: [inst('ai-secret', 'fr_richelieu')],
        deck: [inst('ai-deck-secret', 'fr_ludwik_xiii')],
      },
    });
    const session = new BattleSession(raw);

    expect(Object.keys(session)).toEqual([]);
    expect(Object.getOwnPropertyNames(session)).toEqual([]);
    expect(Object.getOwnPropertySymbols(session)).toEqual([]);
    expect(JSON.stringify(session)).toBe('{}');

    const view = session.getView('player');
    expect(view.sides.ai.hand[0]?.definitionId).toBe(HIDDEN_CARD_UNKNOWN_ID);
    expect(view.sides.ai.deck[0]?.definitionId).toBe(HIDDEN_CARD_UNKNOWN_ID);
    expect(view.sides.player.deck[0]?.definitionId).toBe(HIDDEN_CARD_UNKNOWN_ID);

    // Mutating returned view cannot affect the vault
    view.sides.player.powder = 99;
    expect(session.getView('player').sides.player.powder).toBe(1);
  });
});

describe('non-interference: zero engine/AI secret leaks into UI, previews, queries, or logs', () => {
  it('produces bit-for-bit identical previews, UI HTML, and bribe/shot queries when opponent has counter=1 hidden order (bluff vs real vs auto-fallback vs fizzle)', () => {
    const secretOrders: ActiveHiddenOrder[] = [
      {
        uid: 'ai-ord',
        definitionId: 'fr_halabardnik_kardynala',
        isBluff: true,
        counter: 1,
        durability: 3,
        maxDurability: 3,
        revealedToOpponent: false,
        sourceCard: inst('ai-ord', 'fr_halabardnik_kardynala'),
      },
      {
        uid: 'ai-ord',
        definitionId: 'hist_fr_pajeczyna_richelieu',
        isBluff: false,
        counter: 1,
        durability: 3,
        maxDurability: 3,
        revealedToOpponent: false,
        sourceCard: inst('ai-ord', 'hist_fr_pajeczyna_richelieu'),
      },
      {
        uid: 'ai-ord',
        definitionId: 'hist_os_rajd_akinci',
        isBluff: false,
        counter: 1,
        durability: 3,
        maxDurability: 3,
        revealedToOpponent: false,
        sourceCard: inst('ai-ord', 'hist_os_rajd_akinci'),
      },
      {
        uid: 'ai-ord',
        definitionId: 'hist_pl_zasadzka_las',
        isBluff: false,
        counter: 1,
        durability: 3,
        maxDurability: 3,
        revealedToOpponent: false,
        sourceCard: inst('ai-ord', 'hist_pl_zasadzka_las'),
      },
    ];

    const buildScenario = (hiddenOrder: ActiveHiddenOrder): BattleState => {
      const base = createBattleState({
        seed: 777,
        terrainId: 'forest',
        player: {
          factionId: 'poland',
          leaderId: 'pl_l1',
          hand: [
            inst('p-play', 'pl_szlachcic'),
            inst('p-discard', 'pl_kozak'),
            inst('p-recon', 'hist_nt_zwiad_podsluch'),
          ],
          deck: [inst('p-deck-1', 'pl_husaria')],
        },
        ai: {
          factionId: 'france',
          leaderId: 'fr_l1',
          hand: [inst('ai-h1', 'fr_ludwik_xiii')],
          deck: [inst('ai-d1', 'fr_dartagnan')],
        },
      });
      return {
        ...base,
        sides: {
          ...base.sides,
          player: {
            ...base.sides.player,
            powder: 2,
            board: {
              close: [],
              ranged: [],
              siege: [inst('p-gun', 'hist_pl_dziala_koronne', { charges: 2 })],
            },
          },
          ai: {
            ...base.sides.ai,
            board: {
              close: [inst('ai-merc', 'hist_fr_pulk_niemiecki')],
              ranged: [],
              siege: [],
            },
            hiddenOrder,
          },
        },
      };
    };

    const scenarios = secretOrders.map(buildScenario);
    const playAction: BattleAction = {
      type: 'PLAY_CARD',
      actor: 'player',
      cardUid: 'p-play',
      row: 'close',
    };

    const baseline = scenarios[0]!;
    const baseView = createBattleView(baseline, 'player');
    const basePreview = previewBattleAction(baseline, playAction);
    const baseHtmlWithPreview = renderBattleScreen(
      baseline,
      'p-play',
      '',
      { row: 'close' },
    );
    const baseBribe = describeBribePreview(
      baseline,
      'player',
      'close',
      'ai-merc',
      'p-discard',
    );
    const baseWarnings = describeMercenaryLoyaltyWarnings(baseline, {
      type: 'USE_LEADER',
      actor: 'player',
    });
    const baseShot = describeArtilleryShotPreview(baseline, 'player', 'p-gun', {
      targetHiddenOrder: true,
    });
    const baseRecon = describeReconPlay(baseline, 'player', 'close');

    // Forbidden substrings that must NEVER leak into preview log or UI HTML
    for (const forbidden of [
      'Pajęczyna Richelieugo',
      'Rajd akıncı',
      'Zasadzka w lesie',
      'Halabardnik',
      'Ludwik XIII',
      "d'Artagnan",
      'Pusty rozkaz wraca',
    ]) {
      expect(baseHtmlWithPreview).not.toContain(forbidden);
      expect(basePreview.log.map((e) => e.text).join(' ')).not.toContain(
        forbidden,
      );
    }

    for (const candidate of scenarios.slice(1)) {
      expect(createBattleView(candidate, 'player')).toEqual(baseView);
      expect(previewBattleAction(candidate, playAction)).toEqual(basePreview);
      expect(
        renderBattleScreen(candidate, 'p-play', '', { row: 'close' }),
      ).toEqual(baseHtmlWithPreview);
      expect(
        describeBribePreview(candidate, 'player', 'close', 'ai-merc', 'p-discard'),
      ).toEqual(baseBribe);
      expect(
        describeMercenaryLoyaltyWarnings(candidate, {
          type: 'USE_LEADER',
          actor: 'player',
        }),
      ).toEqual(baseWarnings);
      expect(
        describeArtilleryShotPreview(candidate, 'player', 'p-gun', {
          targetHiddenOrder: true,
        }),
      ).toEqual(baseShot);
      expect(describeReconPlay(candidate, 'player', 'close')).toEqual(baseRecon);
    }
  });

  it('prevents peek-and-cancel leaks on scouting, deck draws, and reserve rows while preserving real scout results on commit', () => {
    const makeScoutState = (
      aiHandId: string,
      aiReserveId: string,
      aiReserveRow: 'close' | 'ranged',
      ownDeckId: string,
      rngState: number,
    ): BattleState => {
      const base = createBattleState({
        seed: 500,
        terrainId: 'plain',
        player: {
          factionId: 'france',
          leaderId: 'fr_l1',
          hand: [
            inst('p-mark', 'hist_nt_markietanka'),
            inst('p-cab', 'hist_fr_cabinet_noir'),
            inst('p-spy', 'os_szpieg_porty'),
            inst('p-swap', 'fr_dobosz_gwardii'),
          ],
          deck: [inst('p-top-deck', ownDeckId)],
        },
        ai: {
          factionId: 'poland',
          leaderId: 'pl_l1',
          hand: [inst('ai-secret-hand', aiHandId)],
          deck: [inst('ai-secret-deck', 'pl_jan_iii_sobieski')],
        },
      });
      return {
        ...base,
        rngState,
        sides: {
          ...base.sides,
          ai: {
            ...base.sides.ai,
            reserve: {
              card: inst('ai-secret-res', aiReserveId),
              row: aiReserveRow,
            },
          },
        },
      };
    };

    const stateA = makeScoutState(
      'pl_husaria',
      'hist_nt_kozacy_zap',
      'close',
      'fr_ludwik_xiii',
      12345,
    );
    const stateB = makeScoutState(
      'pl_tatarzy',
      'pl_szlachcic',
      'ranged',
      'fr_richelieu',
      98765,
    );

    const actionsToPreview: BattleAction[] = [
      {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'p-mark',
        row: 'ranged',
        marketChoice: 'scout',
      },
      {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'p-cab',
        row: 'ranged',
        swapHandCardUid: 'p-swap',
      },
      {
        type: 'PLAY_CARD',
        actor: 'player',
        cardUid: 'p-spy',
        row: 'ranged',
      },
    ];

    for (const action of actionsToPreview) {
      const prevA = previewBattleAction(stateA, action);
      const prevB = previewBattleAction(stateB, action);
      expect(prevA).toEqual(prevB);
      const combinedLog = prevA.log.map((e) => e.text).join(' ');
      expect(combinedLog).not.toContain('Husaria');
      expect(combinedLog).not.toContain('Kozacy');
      expect(combinedLog).not.toContain('Ludwik XIII');
    }

    // Committing Markietanka scout through BattleSession DOES reveal the real scouted cards!
    const session = new BattleSession(stateA);
    const committed = session.dispatch(actionsToPreview[0]!);
    const realLog = committed.log.map((e) => e.text).join(' ');
    expect(realLog).toContain('Husaria');
    expect(realLog).toContain('Kozacy zaporoscy w Walce Wręcz');
  });

  it('guarantees AI decisions are invariant to all unrevealed player secrets and runs full BattleSession games with zero leaks', () => {
    const base = createStandardBattleState(2026, {
      playerFactionId: 'poland',
      aiFactionId: 'ottoman',
      terrainId: 'forest',
    });
    const session = new BattleSession(base);
    const allNamesById = new Map(CARD_DEFINITIONS.map((c) => [c.id, c.name]));

    let steps = 0;
    while (session.phase !== 'MATCH_END' && steps < 180) {
      steps += 1;
      if (session.phase === 'MULLIGAN') {
        session.dispatch({
          type: 'FINISH_MULLIGAN',
          actor: 'player',
          swapHandCardUids: [],
        });
        continue;
      }
      if (session.phase === 'RECON') {
        const view = session.getView('player');
        if (view.reconResult === null) {
          session.resolveRecon(
            chooseReconCardUid(view, 'player'),
            chooseReconCardUid,
          );
        } else {
          session.dispatch({ type: 'FINISH_RECON' });
        }
        continue;
      }
      if (session.phase === 'ROUND_PENDING') {
        session.dispatch({ type: 'END_ROUND' });
        continue;
      }
      if (session.phase === 'ROUND_END') {
        session.dispatch({ type: 'START_NEXT_ROUND' });
        continue;
      }

      const active = session.activePlayer;
      if (!active) break;

      const outcome =
        active === 'ai'
          ? session.stepAi(chooseAiAction).outcome
          : session.dispatch(chooseAiAction(session.getView('player'), 'player'));

      // Every opponent hand/deck card and unrevealed hidden order in player's view MUST be redacted
      for (const card of outcome.state.sides.ai.hand) {
        expect(card.definitionId).toBe(HIDDEN_CARD_UNKNOWN_ID);
      }
      for (const card of outcome.state.sides.ai.deck) {
        expect(card.definitionId).toBe(HIDDEN_CARD_UNKNOWN_ID);
      }
      const aiOrder = outcome.state.sides.ai.hiddenOrder;
      if (aiOrder && !aiOrder.revealedToOpponent) {
        expect(aiOrder.definitionId).toBe(HIDDEN_ORDER_UNKNOWN_ID);
        expect(aiOrder.isBluff).toBe(false);
      }

      // Verify rendered HTML contains no unrevealed AI hidden order name
      let authoritativeSnapshot: BattleState | null = null;
      session.persistWith((s) => {
        authoritativeSnapshot = s;
      });
      const realAiOrder = (authoritativeSnapshot as BattleState | null)?.sides.ai
        .hiddenOrder;
      if (realAiOrder && !realAiOrder.revealedToOpponent) {
        const secretName = allNamesById.get(realAiOrder.definitionId);
        // Only check unique secret order names not currently on board/grave/player hand
        const publicIds = new Set([
          ...outcome.state.sides.player.hand.map((c) => c.definitionId),
          ...outcome.state.sides.player.grave.map((c) => c.definitionId),
          ...outcome.state.sides.ai.grave.map((c) => c.definitionId),
          ...Object.values(outcome.state.sides.player.board)
            .flat()
            .map((c) => c.definitionId),
          ...Object.values(outcome.state.sides.ai.board)
            .flat()
            .map((c) => c.definitionId),
        ]);
        if (secretName && !publicIds.has(realAiOrder.definitionId)) {
          const html = renderBattleScreen(
            outcome.state,
            null,
            '',
            null,
            outcome.log,
          );
          expect(html).not.toContain(secretName);
        }
      }
    }

    expect(steps).toBeGreaterThan(5);
  });
});
