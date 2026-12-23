import {
  applyBattleAction,
  getMatchWinner,
  type BattleAction,
  type BattleEvent,
  type BattlePhase,
  type BattleState,
  type PlayerId,
} from './battle';
import {
  createBattleView,
  sanitizeBattleEventsForViewer,
  type BattleView,
} from './battle-view';
import { battleEventsToLog, type BattleLogEntry } from './log';

export interface BattleViewOutcome {
  readonly state: BattleView;
  readonly events: BattleEvent[];
  readonly log: BattleLogEntry[];
}

/**
 * Authoritative battle state vault.
 * Holds the true `BattleState` in a private `#state` field so UI and orchestrator
 * code can never accidentally read or mutate opponent secrets, deck order, or PRNG state.
 */
export class BattleSession {
  #state: BattleState;

  constructor(initialState: BattleState) {
    this.#state = structuredClone(initialState);
  }

  getView(viewer: PlayerId): BattleView {
    return createBattleView(this.#state, viewer);
  }

  get phase(): BattlePhase {
    return this.#state.phase;
  }

  get activePlayer(): PlayerId | null {
    return this.#state.activePlayer;
  }

  isSidePassed(player: PlayerId): boolean {
    return this.#state.sides[player].passed;
  }

  getFactionId(player: PlayerId): string {
    return this.#state.sides[player].factionId;
  }

  getMatchWinner(): PlayerId | 'draw' {
    return getMatchWinner(this.#state);
  }

  dispatch(action: BattleAction, viewer: PlayerId = 'player'): BattleViewOutcome {
    const result = applyBattleAction(this.#state, action);
    this.#state = result.state;
    return this.#buildOutcome(result.events, viewer);
  }

  stepAi(
    chooseAction: (view: BattleView, actor: 'ai') => BattleAction,
    viewer: PlayerId = 'player',
  ): { action: BattleAction; outcome: BattleViewOutcome } {
    const aiView = createBattleView(this.#state, 'ai');
    const action = chooseAction(aiView, 'ai');
    const outcome = this.dispatch(action, viewer);
    return { action, outcome };
  }

  resolveRecon(
    playerCardUid: string,
    chooseAiReconCardUid: (view: BattleView, actor: 'ai') => string,
    viewer: PlayerId = 'player',
  ): BattleViewOutcome {
    const first = applyBattleAction(this.#state, {
      type: 'SUBMIT_RECON',
      actor: 'player',
      cardUid: playerCardUid,
    });
    this.#state = first.state;
    const aiView = createBattleView(this.#state, 'ai');
    const aiCardUid = chooseAiReconCardUid(aiView, 'ai');
    const second = applyBattleAction(this.#state, {
      type: 'SUBMIT_RECON',
      actor: 'ai',
      cardUid: aiCardUid,
    });
    this.#state = second.state;
    return this.#buildOutcome([...first.events, ...second.events], viewer);
  }

  persistWith(saveFn: (authoritativeState: BattleState) => void): void {
    saveFn(structuredClone(this.#state));
  }

  #buildOutcome(
    rawEvents: readonly BattleEvent[],
    viewer: PlayerId,
  ): BattleViewOutcome {
    // Format log while authoritative card names exist for viewer's own legitimate draws/scouts,
    // with `viewer` filtering out all opponent secrets; then redact private UIDs on both `events` and `log[].event`.
    const log = battleEventsToLog(rawEvents, this.#state, viewer).map(
      (entry) => ({
        text: entry.text,
        event: sanitizeBattleEventsForViewer([entry.event], viewer)[0]!,
      }),
    );
    const events = sanitizeBattleEventsForViewer(rawEvents, viewer);
    const state = createBattleView(this.#state, viewer);
    return { state, events, log };
  }
}
