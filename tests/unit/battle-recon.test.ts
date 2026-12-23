import { describe, expect, it } from 'vitest';
import { chooseReconCardUid } from '../../src/ai/engine-ai';
import { CARD_DEFINITIONS } from '../../src/content/cards';
import {
  applyBattleAction,
  createBattleState,
  type BattleState,
  type CardInstance,
} from '../../src/game/battle';
import { BattleSession } from '../../src/game/battle-session';
import {
  createCampaignBattleOptions,
  createStandardBattleState,
} from '../../src/game/battle-setup';
import { createCampaignState, type CampaignBattle } from '../../src/game/campaign';
import { battleEventsToLog } from '../../src/game/log';
import {
  loadBattleState,
  parseCampaignSave,
  saveBattleState,
  type CampaignStorage,
} from '../../src/save/campaign-save';

class MemoryStorage implements CampaignStorage {
  private readonly items = new Map<string, string>();
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }
}

const inst = (uid: string, definitionId: string): CardInstance => ({
  uid,
  definitionId,
  damage: 0,
  bonus: 0,
});

function findCard(predicate: (c: (typeof CARD_DEFINITIONS)[number]) => boolean) {
  const found = CARD_DEFINITIONS.find(predicate);
  if (!found) throw new Error('Expected matching card definition');
  return found;
}

describe('Rekonesans (opening initiative bid)', () => {
  it('higher strength wins Round 1 initiative, sends both cards to grave, and consumes no resources', () => {
    const strongClose = findCard(
      (c) => c.row === 'close' && !c.special && !c.hero && c.str >= 6,
    );
    const weakClose = findCard(
      (c) => c.row === 'close' && !c.special && !c.hero && c.str <= 4,
    );
    const extraCard = findCard(
      (c) => c.row === 'ranged' && !c.special && !c.hero,
    );

    const state = createBattleState({
      seed: 1001,
      terrainId: 'plain',
      recon: true,
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [inst('p-bid', strongClose.id), inst('p-keep', extraCard.id)],
      },
      ai: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand: [inst('ai-bid', weakClose.id), inst('ai-keep', extraCard.id)],
      },
    });

    expect(state.phase).toBe('RECON');
    const step1 = applyBattleAction(state, {
      type: 'SUBMIT_RECON',
      actor: 'player',
      cardUid: 'p-bid',
    });
    expect(step1.state.reconResult).toBeNull();

    const step2 = applyBattleAction(step1.state, {
      type: 'SUBMIT_RECON',
      actor: 'ai',
      cardUid: 'ai-bid',
    });
    expect(step2.state.reconResult).toMatchObject({
      winner: 'player',
      reason: 'strength',
      coinWinner: null,
      returnedToHand: false,
    });
    expect(step2.state.sides.player.hand.map((c) => c.uid)).toEqual(['p-keep']);
    expect(step2.state.sides.player.grave.map((c) => c.uid)).toEqual(['p-bid']);
    expect(step2.state.sides.ai.hand.map((c) => c.uid)).toEqual(['ai-keep']);
    expect(step2.state.sides.ai.grave.map((c) => c.uid)).toEqual(['ai-bid']);
    expect(step2.state.sides.player.leaderUsed).toBe(false);
    expect(step2.state.sides.player.activeOrder).toBeNull();
    expect(step2.state.sides.player.powder).toBe(1);
    expect(step2.state.sides.player.fireTokens).toBe(0);

    const started = applyBattleAction(step2.state, { type: 'FINISH_RECON' });
    expect(started.state.phase).toBe('PLAYER_TURN');
    expect(started.state.activePlayer).toBe('player');
    expect(started.state.roundStarters[1]).toBe('player');
  });

  it('resolves strength ties by card type order: Walka Wręcz > Dystans > Oblężenie > specjalna and sends both to grave', () => {
    const close5 = findCard(
      (c) => c.row === 'close' && !c.special && !c.hero && c.str === 5,
    );
    const ranged5 = findCard(
      (c) => c.row === 'ranged' && !c.special && !c.hero && c.str === 5,
    );
    const siege5 = findCard(
      (c) => c.row === 'siege' && !c.special && !c.hero && c.str === 5,
    );
    const special = findCard((c) => c.special === true && c.str === 0);

    // Close > Ranged
    const s1 = createBattleState({
      seed: 2001,
      terrainId: 'plain',
      recon: true,
      player: { factionId: 'poland', leaderId: 'pl_l1', hand: [inst('p1', close5.id)] },
      ai: { factionId: 'france', leaderId: 'fr_l1', hand: [inst('a1', ranged5.id)] },
    });
    const r1 = applyBattleAction(
      applyBattleAction(s1, { type: 'SUBMIT_RECON', actor: 'player', cardUid: 'p1' }).state,
      { type: 'SUBMIT_RECON', actor: 'ai', cardUid: 'a1' },
    );
    expect(r1.state.reconResult).toMatchObject({
      winner: 'player',
      reason: 'type',
      returnedToHand: false,
    });
    expect(r1.state.sides.player.grave.map((c) => c.uid)).toEqual(['p1']);
    expect(r1.state.sides.ai.grave.map((c) => c.uid)).toEqual(['a1']);

    // Ranged > Siege
    const s2 = createBattleState({
      seed: 2002,
      terrainId: 'plain',
      recon: true,
      player: { factionId: 'poland', leaderId: 'pl_l1', hand: [inst('p2', siege5.id)] },
      ai: { factionId: 'france', leaderId: 'fr_l1', hand: [inst('a2', ranged5.id)] },
    });
    const r2 = applyBattleAction(
      applyBattleAction(s2, { type: 'SUBMIT_RECON', actor: 'player', cardUid: 'p2' }).state,
      { type: 'SUBMIT_RECON', actor: 'ai', cardUid: 'a2' },
    );
    expect(r2.state.reconResult).toMatchObject({
      winner: 'ai',
      reason: 'type',
      returnedToHand: false,
    });

    // Siege > Special (special counts as str 0, type special)
    const s3 = createBattleState({
      seed: 2003,
      terrainId: 'plain',
      recon: true,
      player: { factionId: 'poland', leaderId: 'pl_l1', hand: [inst('p3', special.id)] },
      ai: { factionId: 'france', leaderId: 'fr_l1', hand: [inst('a3', siege5.id)] },
    });
    const r3 = applyBattleAction(
      applyBattleAction(s3, { type: 'SUBMIT_RECON', actor: 'player', cardUid: 'p3' }).state,
      { type: 'SUBMIT_RECON', actor: 'ai', cardUid: 'a3' },
    );
    expect(r3.state.reconResult).toMatchObject({
      winner: 'ai',
      reason: 'strength',
      bids: {
        player: { strength: 0, cardType: 'special' },
        ai: { strength: 5, cardType: 'siege' },
      },
    });
  });

  it('resolves strength+type ties with a deterministic seeded coin flip and returns both cards to hand', () => {
    const close5 = findCard(
      (c) => c.row === 'close' && !c.special && !c.hero && c.str === 5,
    );

    const runWithSeed = (seed: number) => {
      const s = createBattleState({
        seed,
        terrainId: 'plain',
        recon: true,
        player: { factionId: 'poland', leaderId: 'pl_l1', hand: [inst('p1', close5.id)] },
        ai: { factionId: 'france', leaderId: 'fr_l1', hand: [inst('a1', close5.id)] },
      });
      const r = applyBattleAction(
        applyBattleAction(s, { type: 'SUBMIT_RECON', actor: 'player', cardUid: 'p1' }).state,
        { type: 'SUBMIT_RECON', actor: 'ai', cardUid: 'a1' },
      );
      return r.state;
    };

    const runA = runWithSeed(4242);
    const runB = runWithSeed(4242);
    expect(runA.reconResult).toEqual(runB.reconResult);
    expect(runA.reconResult?.reason).toBe('coin');
    expect(runA.reconResult?.coinWinner).toBe(runA.reconResult?.winner);
    expect(runA.reconResult?.returnedToHand).toBe(true);
    expect(runA.sides.player.hand.map((c) => c.uid)).toEqual(['p1']);
    expect(runA.sides.ai.hand.map((c) => c.uid)).toEqual(['a1']);
    expect(runA.sides.player.grave).toEqual([]);
    expect(runA.sides.ai.grave).toEqual([]);
  });

  it('counts heroes by their strength and type and sends them to grave after recon', () => {
    const hero = findCard((c) => c.hero === true && c.str >= 10);
    const close5 = findCard(
      (c) => c.row === 'close' && !c.special && !c.hero && c.str === 5,
    );
    const s = createBattleState({
      seed: 3001,
      terrainId: 'plain',
      recon: true,
      player: { factionId: 'poland', leaderId: 'pl_l1', hand: [inst('p-hero', hero.id)] },
      ai: { factionId: 'france', leaderId: 'fr_l1', hand: [inst('a-unit', close5.id)] },
    });
    const r = applyBattleAction(
      applyBattleAction(s, { type: 'SUBMIT_RECON', actor: 'player', cardUid: 'p-hero' }).state,
      { type: 'SUBMIT_RECON', actor: 'ai', cardUid: 'a-unit' },
    );
    expect(r.state.reconResult?.winner).toBe('player');
    expect(r.state.reconResult?.bids.player.strength).toBe(hero.str);
    expect(r.state.sides.player.grave.map((c) => c.uid)).toEqual(['p-hero']);
  });

  it('starts Round 2/3 with previous winner, and on a draw starts whoever did NOT start the previous round', () => {
    const unit = findCard(
      (c) => c.row === 'close' && !c.special && !c.hero && c.str === 5,
    );
    // Use Poland vs Spain so a score tie is a true draw (France wins ties)
    const initial = createBattleState({
      seed: 4001,
      terrainId: 'plain',
      starter: 'player',
      player: {
        factionId: 'poland',
        leaderId: 'pl_l1',
        hand: [inst('p1', unit.id)],
        deck: [inst('pd1', unit.id)],
      },
      ai: {
        factionId: 'spain',
        leaderId: 'es_l1',
        hand: [inst('a1', unit.id)],
        deck: [inst('ad1', unit.id)],
      },
    });
    // Both pass at 0:0 -> draw in Round 1 (started by player)
    const pPass = applyBattleAction(initial, { type: 'PASS', actor: 'player' });
    const aPass = applyBattleAction(pPass.state, { type: 'PASS', actor: 'ai' });
    const r1End = applyBattleAction(aPass.state, { type: 'END_ROUND' });
    expect(r1End.state.roundResult?.winner).toBe('draw');

    const r2 = applyBattleAction(r1End.state, { type: 'START_NEXT_ROUND' });
    expect(r2.state.phase).toBe('AI_TURN');
    expect(r2.state.activePlayer).toBe('ai');
    expect(r2.state.roundStarters[2]).toBe('ai');
    expect(r2.state.roundStartReason).toBe('prev-draw');
  });

  it('skips recon when recon: false (player starts R1) and disables recon in Szturm/Oblężenie (defender starts)', () => {
    const noRecon = createStandardBattleState(5001, {
      playerFactionId: 'poland',
      aiFactionId: 'france',
      terrainId: 'plain',
      recon: false,
    });
    const afterMulligan = applyBattleAction(noRecon, {
      type: 'FINISH_MULLIGAN',
      actor: 'player',
      swapHandCardUids: [],
    });
    expect(afterMulligan.state.phase).toBe('PLAYER_TURN');
    expect(afterMulligan.state.activePlayer).toBe('player');

    const fortressBattle: CampaignBattle = {
      attackerFactionId: 'poland',
      defenderFactionId: 'france',
      attackerArmyId: 'pl-1',
      fromProvinceId: 'wars',
      targetProvinceId: 'krak',
      terrainId: 'fortress',
      attackerLeaderId: 'pl_l1',
      defenderLeaderId: 'fr_l1',
      attackerDeckSize: 20,
      defenderDeckSize: 18,
      defenderHasArmy: true,
    };
    const assaultOpts = createCampaignBattleOptions(
      fortressBattle,
      'poland',
      { faction: [], neutral: [] },
      'spring',
    );
    expect(assaultOpts.recon).toBe(false);
    expect(assaultOpts.starter).toBe('ai'); // AI is defender

    const defenderOpts = createCampaignBattleOptions(
      fortressBattle,
      'france',
      { faction: [], neutral: [] },
      'spring',
    );
    expect(defenderOpts.recon).toBe(false);
    expect(defenderOpts.starter).toBe('player'); // Player is defender

    const fieldBattle: CampaignBattle = {
      ...fortressBattle,
      terrainId: 'plain',
    };
    const fieldOpts = createCampaignBattleOptions(
      fieldBattle,
      'poland',
      { faction: [], neutral: [] },
      'spring',
      false,
    );
    expect(fieldOpts.recon).toBe(true);
  });

  it('persists recon result and roundStarters across save/load and migrates legacy saves to recon: false', () => {
    const close6 = findCard(
      (c) => c.row === 'close' && !c.special && !c.hero && c.str >= 6,
    );
    const close4 = findCard(
      (c) => c.row === 'close' && !c.special && !c.hero && c.str <= 4,
    );
    const state = createBattleState({
      seed: 6001,
      terrainId: 'plain',
      recon: true,
      player: { factionId: 'poland', leaderId: 'pl_l1', hand: [inst('p1', close4.id)] },
      ai: { factionId: 'france', leaderId: 'fr_l1', hand: [inst('a1', close6.id)] },
    });
    const resolved = applyBattleAction(
      applyBattleAction(state, { type: 'SUBMIT_RECON', actor: 'player', cardUid: 'p1' }).state,
      { type: 'SUBMIT_RECON', actor: 'ai', cardUid: 'a1' },
    ).state;
    const started = applyBattleAction(resolved, { type: 'FINISH_RECON' }).state;

    const storage = new MemoryStorage();
    saveBattleState(storage, started);
    const loaded = loadBattleState(storage);
    expect(loaded?.recon).toBe(true);
    expect(loaded?.reconResult?.winner).toBe('ai');
    expect(loaded?.roundStarters[1]).toBe('ai');
    expect(loaded?.activePlayer).toBe('ai');

    // Legacy v6 campaign save without recon fields -> recon: false, player starts
    const legacyBattle = { ...started } as Record<string, unknown>;
    delete legacyBattle.recon;
    delete legacyBattle.reconResult;
    delete legacyBattle.reconPendingBids;
    delete legacyBattle.roundStarters;
    delete legacyBattle.roundStartReason;
    const migrated = parseCampaignSave(
      JSON.stringify({
        version: 6,
        savedAt: 1_700_000_000_999,
        campaign: createCampaignState(303),
        battleState: legacyBattle,
      }),
    );
    expect(migrated.version).toBe(7);
    const mb = migrated.battleState as BattleState;
    expect(mb.recon).toBe(false);
    expect(mb.reconResult).toBeNull();
    expect(mb.roundStarters[1]).toBe('player');
  });

  it('never leaks AI card name in battle log before reveal, and logs full details after reveal', () => {
    const close6 = findCard(
      (c) => c.row === 'close' && !c.special && !c.hero && c.str >= 6,
    );
    const ranged4 = findCard(
      (c) => c.row === 'ranged' && !c.special && !c.hero && c.str <= 5,
    );
    const state = createBattleState({
      seed: 7001,
      terrainId: 'plain',
      recon: true,
      player: { factionId: 'poland', leaderId: 'pl_l1', hand: [inst('p1', ranged4.id)] },
      ai: { factionId: 'france', leaderId: 'fr_l1', hand: [inst('a1', close6.id)] },
    });

    const session = new BattleSession(state);
    // AI submits first -> log must NOT reveal AI card name
    const preReveal = session.dispatch(
      { type: 'SUBMIT_RECON', actor: 'ai', cardUid: 'a1' },
      'player',
    );
    const preLogText = preReveal.log.map((e) => e.text).join(' ');
    expect(preLogText).not.toContain(close6.name);
    expect(JSON.stringify(preReveal.events)).not.toContain('a1');

    // Player submits -> simultaneous reveal, log contains both names, strengths, types, starter
    const postReveal = session.dispatch(
      { type: 'SUBMIT_RECON', actor: 'player', cardUid: 'p1' },
      'player',
    );
    const postLogText = postReveal.log.map((e) => e.text).join(' ');
    expect(postLogText).toContain(close6.name);
    expect(postLogText).toContain(ranged4.name);
    expect(postLogText).toContain('Zaczyna AI');

    // Verify battleEventsToLog on coin tie includes coin note
    const tieState = createBattleState({
      seed: 7002,
      terrainId: 'plain',
      recon: true,
      player: { factionId: 'poland', leaderId: 'pl_l1', hand: [inst('p2', close6.id)] },
      ai: { factionId: 'france', leaderId: 'fr_l1', hand: [inst('a2', close6.id)] },
    });
    const tieRes = applyBattleAction(
      applyBattleAction(tieState, { type: 'SUBMIT_RECON', actor: 'player', cardUid: 'p2' }).state,
      { type: 'SUBMIT_RECON', actor: 'ai', cardUid: 'a2' },
    );
    const tieLog = battleEventsToLog(tieRes.events, tieRes.state, 'player')
      .map((e) => e.text)
      .join(' ');
    expect(tieLog).toContain('monetą');
    expect(tieLog).toContain('Karty wracają na rękę');
  });

  it('AI chooses recon bid deterministically: prefers 5-7 Close, avoids heroes and only artillery when alt >= 4 exists', () => {
    const hero = findCard((c) => c.hero === true && c.str >= 10);
    const artillery = findCard((c) => c.artillery === true);
    const close6 = findCard(
      (c) =>
        c.row === 'close' &&
        !c.special &&
        !c.hero &&
        !c.mercenary &&
        c.ability !== 'bond' &&
        c.ability !== 'spy' &&
        c.ability !== 'medic' &&
        c.str >= 5 &&
        c.str <= 7,
    );
    const ranged6 = findCard(
      (c) =>
        c.row === 'ranged' &&
        !c.special &&
        !c.hero &&
        !c.mercenary &&
        c.str === close6.str,
    );
    const special = findCard((c) => c.special === true && c.str === 0);

    const state = createBattleState({
      seed: 8001,
      terrainId: 'plain',
      recon: true,
      player: { factionId: 'poland', leaderId: 'pl_l1', hand: [inst('p1', close6.id)] },
      ai: {
        factionId: 'france',
        leaderId: 'fr_l1',
        hand: [
          inst('ai-hero', hero.id),
          inst('ai-gun', artillery.id),
          inst('ai-special', special.id),
          inst('ai-ranged', ranged6.id),
          inst('ai-close', close6.id),
        ],
      },
    });

    const pick1 = chooseReconCardUid(state, 'ai');
    const pick2 = chooseReconCardUid(state, 'ai');
    expect(pick1).toBe('ai-close');
    expect(pick2).toBe(pick1);
  });
});
