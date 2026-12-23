import {
  BattleActionError,
  type BattleAction,
  type BattleActionResult,
  type BattleEvent,
  type BattleRow,
  type BattleState,
  type PlayerId,
} from '../game/battle';
import type { BattleViewOutcome } from '../game/battle-session';
import {
  createBattleView,
  sanitizeBattleEventsForViewer,
  type BattleView,
} from '../game/battle-view';
import {
  battleEventsToLog,
  classifyBattleEvent,
  groupBattleLogEntries,
  type BattleLogEntry,
} from '../game/log';
import { scoreBattleSide } from '../game/scoring';
import { isMusicEnabled } from '../audio/music';
import { getGraphicUrl } from './artwork';
import {
  resolveBoardTargetingContext,
  type BoardTargetRef,
} from './battle-targeting';
import { animateHiddenOrderEvents } from './hidden-order-animations';
import { animateLeaderEvents } from './leader-animations';
import {
  animateMercenaryAndPolishEvents,
  captureBoardAnimationSnapshot,
  type BoardAnimationSnapshot,
} from './mercenary-animations';
import {
  animateReconRevealSequence,
  showRoundStartBanner,
} from './recon-animations';
import { destroyBattleBannerQueue } from './toast-queue';
import {
  cardMarkup,
  fortificationDomeMarkup,
  fortificationSlotMarkup,
  gemsMarkup,
  hiddenOrderSlotMarkup,
  laneMarkup,
  medicGraveOverlayMarkup,
  sideHeaderMarkup,
  targetingBarMarkup,
} from './battle/board-markup';
import {
  boardArtworkByFaction,
  cardDefinition,
  escapeHtml,
  formatBattleActionError,
  getAutoRoundEndAction,
  terrainDefinitions,
  type BattleConfirmation,
  type BribeSelection,
  type PlaySelection,
} from './battle/helpers';
import {
  createBattleInteractionHandlers,
  type BattleUiState,
} from './battle/interactions';
import {
  bribePanelMarkup,
  confirmationMarkup,
  maneuverPanelMarkup,
  mulliganMarkup,
  orderSelectionMarkup,
  playSelectionMarkup,
  reconMarkup,
} from './battle/overlay-markup';
import { animateTableEvents } from './battle/table-animations';
import {
  animateArtilleryShot,
  animateFortificationEvents,
  animateLogisticsExplosion,
} from './battle/vfx';

export { formatBattleActionError, getAutoRoundEndAction };

export function renderBattleScreen(
  rawState: BattleState | BattleView,
  selectedCardUid: string | null = null,
  errorMessage = '',
  selection: PlaySelection | null = null,
  logEntries: readonly BattleLogEntry[] = [],
  exitLabel = 'Powrót do Menu Głównego',
  boardId = rawState.sides.player.factionId,
  battleContext = '',
  confirmation: BattleConfirmation | null = null,
  mulliganSelected: ReadonlySet<string> = new Set(),
  bribeSelection: BribeSelection | null = null,
  inspectedHiddenOrder: PlayerId | null = null,
  pendingTarget: BoardTargetRef | null = null,
  carryoverUids?: ReadonlySet<string>,
  hasRematch = false,
  reconSelectedCardUid: string | null = null,
  reconRevealedSettled = false,
  noticeMessage = '',
  mobileHandExpanded = false,
): string {
  const state: BattleView = createBattleView(rawState, 'player');
  const terrain = terrainDefinitions.get(state.terrainId);
  if (!terrain) throw new RangeError(`Unknown terrain: ${state.terrainId}`);
  const handCards = state.sides.player.hand;
  const activeHandSelectedUid =
    state.phase === 'RECON' ? reconSelectedCardUid : selectedCardUid;
  const playerHand = handCards
    .map((instance, index) =>
      cardMarkup(
        state,
        'player',
        null,
        instance,
        activeHandSelectedUid,
        undefined,
        false,
        index,
        handCards.length,
      ),
    )
    .join('');
  const season = state.season
    ? {
        spring: '🌸 Wiosna',
        summer: '☀️ Lato',
        autumn: '🍂 Jesień',
        winter: '❄️ Zima',
      }[state.season]
    : '';
  const weather = [
    season ? `<span class="season-chip-hud">${season}</span>` : '',
    state.weather.frost ? '<span class="w-pill">❄️</span>' : '',
    state.weather.fog ? '<span class="w-pill">🌫️</span>' : '',
    state.weather.rain ? '<span class="w-pill">🌧️</span>' : '',
  ].join('');
  const weatherEffectMarkup =
    state.weather.frost || state.weather.fog || state.weather.rain
      ? `<div class="weather-effects" aria-hidden="true">${state.weather.frost ? '<span class="weather-effect snow-effect"></span>' : ''}${state.weather.fog ? '<span class="weather-effect fog-effect"></span>' : ''}${state.weather.rain ? '<span class="weather-effect rain-effect"></span>' : ''}</div>`
      : '';
  const roundAction =
    state.phase === 'MATCH_END'
      ? `<button type="button" class="action-pill round-btn" data-action="return-menu">${escapeHtml(exitLabel)}</button>`
      : '';
  const resolvedRounds = logEntries.flatMap(({ event }) =>
    event.type === 'round-resolved' ? [event] : [],
  );
  const roundScore = resolvedRounds.reduce(
    (score, event) => {
      if (event.winner === 'draw') score.draws += 1;
      else score[event.winner] += 1;
      return score;
    },
    { player: 0, ai: 0, draws: 0 },
  );
  const roundResult = state.roundResult;
  const roundResultTitle =
    state.phase === 'MATCH_END'
      ? state.sides.player.gems > 0 && state.sides.ai.gems <= 0
        ? '👑 ZWYCIĘSTWO W BITWIE!'
        : state.sides.ai.gems > 0 && state.sides.player.gems <= 0
          ? '⚔️ PORAŻKA W BITWIE'
          : '⚖️ KRWAWY REMIS'
      : roundResult?.winner === 'player'
        ? `🏆 Wygrywasz Rundę ${roundResult.round}!`
        : roundResult?.winner === 'ai'
          ? `💀 Przegrywasz Rundę ${roundResult.round}`
          : roundResult
            ? `⚖️ Remis w Rundzie ${roundResult.round}`
            : '';
  const roundScoreMarkup = roundResult
    ? state.phase === 'MATCH_END'
      ? resolvedRounds.length > 0
        ? `<span>Wynik meczu (rundy): Gracz ${roundScore.player} : ${roundScore.ai} AI (remisy: ${roundScore.draws}).</span><span>Ostatnia runda: Gracz ${roundResult.scores.player} : ${roundResult.scores.ai} AI.</span>`
        : `<span>Rozegrane rundy: ${roundResult.round}.</span><span>Ostatnia runda: Gracz ${roundResult.scores.player} : ${roundResult.scores.ai} AI.</span>`
      : `<span>Wynik rundy: Gracz ${roundResult.scores.player} : ${roundResult.scores.ai} AI.</span>`
    : '';
  const battleStats = (() => {
    let unitsDestroyed = 0;
    let artilleryShots = 0;
    let ordersActivated = 0;
    for (const { event } of logEntries) {
      if (event.type === 'unit-died') unitsDestroyed += 1;
      else if (event.type === 'powder-changed' && event.reason === 'shot') artilleryShots += 1;
      else if (event.type === 'hidden-order-activated' || event.type === 'order-triggered') {
        ordersActivated += 1;
      }
    }
    return { rounds: state.round, unitsDestroyed, artilleryShots, ordersActivated };
  })();
  const matchEndStatsMarkup =
    state.phase === 'MATCH_END'
      ? `<div class="match-end-gems">${gemsMarkup(state.sides.player.gems, 'player')}<span>vs</span>${gemsMarkup(state.sides.ai.gems, 'ai')}</div><dl class="match-end-stats"><div><dt>Rundy</dt><dd>${battleStats.rounds}</dd></div><div><dt>Zniszczone</dt><dd>${battleStats.unitsDestroyed}</dd></div><div><dt>Artyleria</dt><dd>${battleStats.artilleryShots}</dd></div><div><dt>Rozkazy</dt><dd>${battleStats.ordersActivated}</dd></div></dl>`
      : '';
  const rematchBtn =
    state.phase === 'MATCH_END' && hasRematch
      ? '<button type="button" class="action-pill round-btn" data-action="rematch">🔄 Zagraj ponownie</button>'
      : '';
  const roundResultMarkup =
    roundResult && state.phase === 'MATCH_END'
      ? `<div class="round-result match-end-modal" role="status"><strong>${escapeHtml(roundResultTitle)}</strong>${matchEndStatsMarkup}${roundScoreMarkup}<span>${state.sides.player.gems > 0 && state.sides.ai.gems <= 0 ? 'Twoja chorągiew łopocze nad pobojowiskiem!' : state.sides.ai.gems > 0 && state.sides.player.gems <= 0 ? 'Tym razem wróg okazał się sprytniejszy.' : 'Obie armie wykrwawiły się do ostatniego żołnierza.'}</span>${roundAction || rematchBtn ? `<div class="round-result-actions">${rematchBtn}${roundAction}</div>` : ''}</div>`
      : '';
  const logGroups = groupBattleLogEntries(logEntries).slice(-24).reverse();
  const latestTwoEntries = logEntries.slice(-2);
  const battleLogGroupsMarkup = logGroups
    .map((group) => {
      const stepLabel =
        group.stepNumber !== null
          ? `#${group.stepNumber} · ${group.badgeLabel}`
          : group.badgeLabel;
      const effectsMarkup = group.effects.length
        ? `<ul class="log-effects">${group.effects
            .map(
              (effect) =>
                `<li class="log-effect log-tone-${effect.tone}"><span class="log-arrow" aria-hidden="true">↳</span><span class="log-icon" aria-hidden="true">${escapeHtml(effect.icon)}</span><span>${escapeHtml(effect.text)}</span></li>`,
            )
            .join('')}</ul>`
        : '';
      return `<li class="log-turn-group log-side-${group.side}"><div class="log-turn-head"><span class="log-step-badge log-badge-${group.side}">${escapeHtml(stepLabel)}</span><span class="log-headline log-tone-${group.headline.tone}"><span class="log-icon" aria-hidden="true">${escapeHtml(group.headline.icon)}</span><span>${escapeHtml(group.headline.text)}</span></span></div>${effectsMarkup}</li>`;
    })
    .join('');
  const latestSummaryMarkup = latestTwoEntries.length
    ? `<span class="battle-log-latest">${latestTwoEntries
        .map((entry) => {
          const meta = classifyBattleEvent(entry.event);
          return `<span class="battle-log-latest-line"><span aria-hidden="true">${escapeHtml(meta.icon)}</span> ${escapeHtml(entry.text)}</span>`;
        })
        .join('')}</span>`
    : '';
  const battleLogMarkup = `<details class="battle-log"><summary aria-label="Dziennik (${logEntries.length})" title="Dziennik (${logEntries.length})"><span class="battle-log-title"><span class="battle-log-icon" aria-hidden="true">📜</span><span class="battle-log-label"> Dziennik</span><span class="battle-log-count"> (${logEntries.length})</span></span>${latestSummaryMarkup}</summary><ul class="battle-log-groups" aria-live="polite">${battleLogGroupsMarkup || '<li class="log-empty">Brak zdarzeń.</li>'}</ul></details>`;
  const boardArtwork = getGraphicUrl(boardArtworkByFaction[boardId] ?? 'bg_table');
  const musicEnabled = isMusicEnabled();
  const phaseLabel: Record<BattleState['phase'], string> = {
    MULLIGAN: 'Wymiana kart',
    RECON: 'Rekonesans',
    PLAYER_TURN: 'Twoja tura',
    AI_TURN: 'Tura przeciwnika',
    ROUND_PENDING: 'Rozstrzygnięcie rundy',
    ROUND_END: 'Wynik rundy',
    MATCH_END: 'Koniec bitwy',
  };

  const artilleryTargetSourceUid = selection?.artillerySourceUid;
  const targeting = resolveBoardTargetingContext(
    state,
    selectedCardUid,
    selection,
    pendingTarget,
  );
  const artilleryAiming = targeting.mode === 'artillery';
  const hasInterceptedTargetPreview = [...targeting.cardPreviews.values()].some(
    (preview) => preview.intercepted,
  );
  const enemyInterceptAim =
    state.sides.ai.fortification !== null &&
    (artilleryAiming || hasInterceptedTargetPreview);
  const targetingBar = targetingBarMarkup(targeting);
  const selectedCardForHighlight =
    selectedCardUid && selection && !selection.artillerySourceUid
      ? state.sides.player.hand.find((instance) => instance.uid === selectedCardUid)
      : undefined;
  const selectedDefForHighlight = selectedCardForHighlight
    ? cardDefinition(selectedCardForHighlight)
    : undefined;
  const highlightedTarget: { side: PlayerId; row: BattleRow } | null =
    selectedDefForHighlight &&
    selection &&
    !selectedDefForHighlight.special &&
    !selectedDefForHighlight.traitor
      ? {
          side: selectedDefForHighlight.ability === 'spy' ? 'ai' : 'player',
          row: selection.row,
        }
      : null;
  const playerScore = scoreBattleSide(state, 'player');
  const aiScore = scoreBattleSide(state, 'ai');
  const orderCounterOne =
    state.sides.player.hiddenOrder?.counter === 1 ||
    state.sides.ai.hiddenOrder?.counter === 1;
  const orderWarningMarkup = orderCounterOne
    ? '<span class="order-counter-warning" role="status">Rozkaz aktywuje się po następnym ruchu przeciwnika</span>'
    : '';
  const overlayPanels = [
    bribePanelMarkup(state, bribeSelection),
    orderSelectionMarkup(state),
    confirmationMarkup(state, confirmation),
    maneuverPanelMarkup(state),
    roundResultMarkup,
    playSelectionMarkup(state, selectedCardUid, selection, targeting),
  ]
    .filter(Boolean)
    .join('');
  const medicGraveOverlay = medicGraveOverlayMarkup(
    state,
    selectedCardUid,
    targeting,
  );
  const noticeBarMarkup =
    !targeting.active && noticeMessage
      ? `<div class="targeting-notice-bar" role="status" aria-live="polite">${escapeHtml(noticeMessage)}</div>`
      : '';
  const hasOverlay = Boolean(overlayPanels);
  const turnDetailMarkup =
    state.phase === 'AI_TURN'
      ? '<span class="turn-ai-note">⏳ Wróg wykonuje ruch…</span>'
      : '';
  const centerContextMarkup = battleContext
    ? `<span class="center-context">⚔️ ${escapeHtml(battleContext)}</span>`
    : '';
  const exitMenuBtn =
    state.phase !== 'MATCH_END'
      ? '<button type="button" class="action-pill hud-menu-btn" data-action="request-exit-menu" aria-label="Menu bitwy" title="Wyjdź do menu (zapis zachowany)">☰</button>'
      : '';

  const effectiveHandExpanded =
    (mobileHandExpanded || state.phase === 'RECON') &&
    targeting.mode !== 'card-unit' &&
    targeting.mode !== 'salwa-unit';

  return `<section id="gameScreen" class="screen active board-theme-${escapeHtml(boardId)}" data-board-theme="${escapeHtml(boardId)}"${battleContext ? ` data-battle-context="${escapeHtml(battleContext)}"` : ''} style="--board-art: url('${escapeHtml(boardArtwork)}')">
    <div class="music-status" role="status" aria-live="polite"></div>
    <header class="top-hud">
      ${sideHeaderMarkup(state, 'ai', terrain, weather)}
      <div class="hud-controls"><button type="button" class="music-toggle" data-action="music-toggle" aria-label="${musicEnabled ? 'Wycisz muzykę' : 'Włącz muzykę'}" aria-pressed="${musicEnabled}" title="${musicEnabled ? 'Wycisz muzykę' : 'Włącz muzykę'}">${musicEnabled ? '♫' : '🔇'}</button></div>
    </header>
    <main class="battlefield${artilleryAiming ? ' artillery-aiming' : ''}${targeting.active ? ' board-targeting-active' : ''}">
      <div class="board-half${enemyInterceptAim ? ' fortification-intercept-aim' : ''}${state.sides.ai.passed ? ' side-passed' : ''}" id="enemyHalf">${laneMarkup(state, 'ai', 'siege', artilleryTargetSourceUid, highlightedTarget, targeting, carryoverUids)}${laneMarkup(state, 'ai', 'ranged', artilleryTargetSourceUid, highlightedTarget, targeting, carryoverUids)}${laneMarkup(state, 'ai', 'close', artilleryTargetSourceUid, highlightedTarget, targeting, carryoverUids)}${fortificationDomeMarkup(state, 'ai')}</div>
      <div class="center-strip${state.phase === 'AI_TURN' ? ' is-ai-turn' : ''}">
        <div class="center-slots center-slots-ai">${fortificationSlotMarkup(state, 'ai', artilleryTargetSourceUid, targeting)}${hiddenOrderSlotMarkup(state, 'ai', artilleryTargetSourceUid, inspectedHiddenOrder, targeting)}</div>
        <div class="center-score-block">
          <div class="center-round-score" aria-label="Wynik rundy ${playerScore} do ${aiScore}"><span class="center-score-val center-score-player">${playerScore}</span><span class="center-score-sep">:</span><span class="center-score-val center-score-ai">${aiScore}</span></div>
          <div class="center-meta"><span id="roundBadge">Runda ${state.round}</span>${centerContextMarkup}</div>
        </div>
        <div class="center-slots center-slots-player">${fortificationSlotMarkup(state, 'player', undefined, targeting)}${hiddenOrderSlotMarkup(state, 'player', undefined, inspectedHiddenOrder, targeting)}</div>
      </div>
      <div class="board-half${state.sides.player.passed ? ' side-passed' : ''}" id="playerHalf">${laneMarkup(state, 'player', 'close', undefined, highlightedTarget, targeting, carryoverUids)}${laneMarkup(state, 'player', 'ranged', undefined, highlightedTarget, targeting, carryoverUids)}${laneMarkup(state, 'player', 'siege', undefined, highlightedTarget, targeting, carryoverUids)}${fortificationDomeMarkup(state, 'player')}</div>
      ${weatherEffectMarkup}
      ${medicGraveOverlay}
      ${reconMarkup(state, reconSelectedCardUid, reconRevealedSettled)}
    </main>
    ${mulliganMarkup(state, mulliganSelected)}
    <footer class="player-console${effectiveHandExpanded ? ' is-hand-expanded' : ''}">
      ${hasOverlay ? `<div class="battle-overlay-dock${targeting.mode === 'card-unit' || targeting.mode === 'salwa-unit' ? ' is-board-targeting' : ''}" data-overlay-dock>${overlayPanels}</div>` : ''}
      <div class="player-bar">
        ${sideHeaderMarkup(state, 'player', terrain)}
        <div class="player-actions">${roundAction && !roundResultMarkup ? roundAction : ''}${exitMenuBtn}</div>
      </div>
      <div class="hand-tray-wrap">
        ${targetingBar}
        ${noticeBarMarkup}
        <div class="ui-error" role="alert"${errorMessage ? '' : ' hidden'}>${escapeHtml(errorMessage)}</div>
        <div class="turn-status-bar${state.phase === 'AI_TURN' ? ' is-ai-turn' : ''}${orderCounterOne ? ' has-order-warning' : ''}">
          <div class="turn-status-main">
            <span class="phase-label" data-phase="${state.phase}">${phaseLabel[state.phase]}</span>
            ${turnDetailMarkup}
            ${orderWarningMarkup}
          </div>
          ${battleLogMarkup}
        </div>
        <div class="hand-dock${effectiveHandExpanded ? ' is-hand-expanded' : ''}">
          <div class="hand-viewport">
            <button type="button" class="mobile-hand-toggle" data-action="toggle-mobile-hand" aria-expanded="${effectiveHandExpanded}" aria-label="${effectiveHandExpanded ? 'Schowaj karty' : `Pokaż całe karty (${handCards.length})`}" title="${effectiveHandExpanded ? 'Schowaj karty' : 'Pokaż całe karty'}">${effectiveHandExpanded ? '▾ Schowaj' : `▲ Ręka (${handCards.length})`}</button>
            <span class="hand-scroll-indicator hand-scroll-left" aria-hidden="true">‹</span>
            <div class="hand-strip" id="playerHand">${playerHand}</div>
            <span class="hand-scroll-indicator hand-scroll-right" aria-hidden="true">›</span>
          </div>
          <button type="button" class="action-pill pass-btn" id="passBtn" data-action="pass" ${state.phase === 'RECON' || state.phase === 'MULLIGAN' || state.activePlayer !== 'player' || state.sides.player.passed || state.pendingHiddenOrderActivation !== null || state.pendingFortificationRetaliation !== null ? 'disabled' : ''}>${state.sides.player.passed ? '✓ Pas' : '🏳️ Pasuj'}</button>
        </div>
      </div>
    </footer>
  </section>`;
}


export interface BattleScreenController {
  update(state: BattleState | BattleView): void;
  applyOutcome(
    outcome: BattleActionResult | BattleViewOutcome,
    action?: BattleAction,
  ): void;
  destroy(): void;
}

export type BattleScreenActionOutcome =
  | BattleState
  | BattleView
  | BattleActionResult
  | BattleViewOutcome;

export function mountBattleScreen(
  root: HTMLElement,
  initialState: BattleState | BattleView,
  onAction: (action: BattleAction) => BattleScreenActionOutcome,
  onExit?: (state: BattleView) => void,
  exitLabel = 'Powrót do Menu Głównego',
  boardId = initialState.sides.player.factionId,
  battleContext = '',
  onRematch?: () => void,
): BattleScreenController {
  const initialView = createBattleView(initialState, 'player');
  const ui: BattleUiState = {
    state: initialView,
    selectedCardUid: null,
    selection: null,
    confirmation: null,
    bribeSelection: null,
    inspectedHiddenOrder: null,
    pendingTarget: null,
    errorMessage: '',
    noticeMessage: '',
    pendingMedicOriginRect: null,
    mulliganSelected: new Set<string>(),
    reconSelectedCardUid: null,
    reconRevealedSettled:
      initialView.phase === 'RECON' && initialView.reconResult !== null,
    mobileHandExpanded: false,
  };

  let errorTimer: number | null = null;
  let noticeTimer: number | null = null;
  let autoRoundTimer: number | null = null;
  let logEntries: BattleLogEntry[] = [];
  const carryoverUids = new Set<string>();
  let renderedBoardCardUids: Set<string> | null = null;
  let logOpen = false;

  const setTransientError = (msg: string) => {
    if (errorTimer !== null) {
      window.clearTimeout(errorTimer);
      errorTimer = null;
    }
    ui.errorMessage = msg;
    if (msg) {
      errorTimer = window.setTimeout(() => {
        errorTimer = null;
        if (ui.errorMessage === msg) {
          ui.errorMessage = '';
          render();
        }
      }, 2500);
    }
  };

  const setTransientNotice = (msg: string) => {
    if (noticeTimer !== null) {
      window.clearTimeout(noticeTimer);
      noticeTimer = null;
    }
    ui.noticeMessage = msg;
    if (msg) {
      noticeTimer = window.setTimeout(() => {
        noticeTimer = null;
        if (ui.noticeMessage === msg) {
          ui.noticeMessage = '';
          render();
        }
      }, 2800);
    }
  };

  const syncHandScrollIndicators = () => {
    const handStrip = root.querySelector<HTMLElement>('#playerHand');
    const viewport = root.querySelector<HTMLElement>('.hand-viewport');
    if (!handStrip || !viewport) return;
    const maxScroll = handStrip.scrollWidth - handStrip.clientWidth;
    viewport.classList.toggle('can-scroll-left', handStrip.scrollLeft > 4);
    viewport.classList.toggle(
      'can-scroll-right',
      maxScroll > 4 && handStrip.scrollLeft < maxScroll - 4,
    );
  };

  const render = () => {
    const existingLog = root.querySelector<HTMLDetailsElement>('details.battle-log');
    if (existingLog) logOpen = existingLog.open;
    const prevHandScrollLeft =
      root.querySelector<HTMLElement>('#playerHand')?.scrollLeft ?? 0;
    const prevLaneScrolls = new Map<string, number>();
    root.querySelectorAll<HTMLElement>('.lane-cards[id]').forEach((el) => {
      if (el.scrollLeft > 0) prevLaneScrolls.set(el.id, el.scrollLeft);
    });
    root.innerHTML = renderBattleScreen(
      ui.state,
      ui.selectedCardUid,
      ui.errorMessage,
      ui.selection,
      logEntries,
      exitLabel,
      boardId,
      battleContext,
      ui.confirmation,
      ui.mulliganSelected,
      ui.bribeSelection,
      ui.inspectedHiddenOrder,
      ui.pendingTarget,
      carryoverUids,
      Boolean(onRematch),
      ui.reconSelectedCardUid,
      ui.reconRevealedSettled,
      ui.noticeMessage,
      ui.mobileHandExpanded,
    );
    const nextLog = root.querySelector<HTMLDetailsElement>('details.battle-log');
    if (nextLog && logOpen) nextLog.open = true;
    const nextHand = root.querySelector<HTMLElement>('#playerHand');
    if (nextHand) {
      if (prevHandScrollLeft > 0) nextHand.scrollLeft = prevHandScrollLeft;
      nextHand.addEventListener('scroll', syncHandScrollIndicators, {
        passive: true,
      });
    }
    prevLaneScrolls.forEach((scrollLeft, id) => {
      const laneEl = root.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
      if (laneEl) laneEl.scrollLeft = scrollLeft;
    });
    syncHandScrollIndicators();
    const boardCards =
      root.querySelectorAll<HTMLElement>('.board-card[data-card-uid]');
    const nextBoardCardUids = new Set<string>();
    boardCards.forEach((card) => {
      const cardUid = card.dataset.cardUid;
      if (!cardUid) return;
      nextBoardCardUids.add(cardUid);
      if (renderedBoardCardUids && !renderedBoardCardUids.has(cardUid)) {
        card.classList.add('just-landed');
        if (card.dataset.side === 'ai') {
          card.classList.add('ai-just-landed');
        }
      }
    });
    renderedBoardCardUids = nextBoardCardUids;
  };

  const captureBoardSnapshot = (): BoardAnimationSnapshot =>
    captureBoardAnimationSnapshot(root);

  const commitOutcome = (
    outcome: BattleScreenActionOutcome,
    snapshot: BoardAnimationSnapshot,
    action?: BattleAction,
  ) => {
    const explosionVisuals: Array<{
      event: Extract<BattleEvent, { type: 'logistics-exploded' }>;
      sourceRect: DOMRect;
      targetRects: Map<string, DOMRect>;
      sourceSnapshot: HTMLElement | null;
    }> = [];
    let dispatchedEvents: BattleEvent[] = [];
    let newEntries: BattleLogEntry[] = [];

    if ('state' in outcome && 'events' in outcome) {
      dispatchedEvents = sanitizeBattleEventsForViewer(
        outcome.events,
        'player',
      );
      for (const event of dispatchedEvents) {
        if (event.type !== 'logistics-exploded') continue;
        const sourceRect =
          snapshot.preBoardRects.get(event.cardUid) ??
          new DOMRect(innerWidth / 2, innerHeight / 2, 60, 80);
        const targetRects = new Map<string, DOMRect>();
        for (const uid of event.targets) {
          const rect = snapshot.preBoardRects.get(uid);
          if (rect) targetRects.set(uid, rect);
        }
        explosionVisuals.push({
          event,
          sourceRect,
          targetRects,
          sourceSnapshot: snapshot.preBoardClones.get(event.cardUid) ?? null,
        });
      }
      ui.state = createBattleView(outcome.state, 'player');
      newEntries =
        'log' in outcome
          ? outcome.log
          : battleEventsToLog(dispatchedEvents, ui.state, 'player');
      logEntries = [...logEntries, ...newEntries];
    } else {
      ui.state = createBattleView(outcome, 'player');
    }

    if (dispatchedEvents.some((e) => e.type === 'round-started')) {
      carryoverUids.clear();
      for (const sideId of ['player', 'ai'] as const) {
        for (const r of ['close', 'ranged', 'siege'] as const) {
          for (const card of ui.state.sides[sideId].board[r]) {
            carryoverUids.add(card.uid);
          }
        }
      }
    }

    const reconResolvedEvent = dispatchedEvents.find(
      (e): e is Extract<BattleEvent, { type: 'recon-resolved' }> =>
        e.type === 'recon-resolved',
    );
    const roundStartedEvent = dispatchedEvents.find(
      (e): e is Extract<BattleEvent, { type: 'round-started' }> =>
        e.type === 'round-started',
    );
    if (reconResolvedEvent) {
      ui.reconSelectedCardUid = null;
      ui.reconRevealedSettled = false;
    } else if (ui.state.phase !== 'RECON') {
      ui.reconSelectedCardUid = null;
      ui.reconRevealedSettled = false;
    }

    const noTargetEvent = dispatchedEvents.find(
      (e): e is Extract<BattleEvent, { type: 'effect-no-target' }> =>
        e.type === 'effect-no-target' && e.actor === 'player',
    );
    if (noTargetEvent) {
      setTransientNotice(
        noTargetEvent.reason === 'no-revive'
          ? 'Brak karty do wskrzeszenia'
          : 'Brak celu',
      );
    }

    const medicOrigin = ui.pendingMedicOriginRect;
    ui.pendingMedicOriginRect = null;

    ui.selectedCardUid = null;
    ui.selection = null;
    ui.confirmation = null;
    ui.bribeSelection = null;
    ui.inspectedHiddenOrder = null;
    ui.pendingTarget = null;
    ui.mobileHandExpanded = false;
    setTransientError('');
    render();

    if (reconResolvedEvent) {
      animateReconRevealSequence(root, reconResolvedEvent.result);
    }
    if (roundStartedEvent) {
      showRoundStartBanner(root, ui.state, roundStartedEvent.starter);
    }

    if (dispatchedEvents.length > 0) {
      animateFortificationEvents(root, dispatchedEvents);
      animateTableEvents(
        root,
        dispatchedEvents,
        newEntries,
        snapshot,
        action,
        medicOrigin,
      );
      animateLeaderEvents(root, dispatchedEvents, snapshot.preBoardRects);
      animateMercenaryAndPolishEvents(root, dispatchedEvents, snapshot, action);
      animateHiddenOrderEvents(root, dispatchedEvents, snapshot, action);
    }
    for (const visual of explosionVisuals) {
      animateLogisticsExplosion(
        root,
        visual.event,
        visual.sourceRect,
        visual.targetRects,
        visual.sourceSnapshot,
        action?.type === 'FIRE_ARTILLERY' ? 480 : 0,
      );
    }
    scheduleAutoRoundAdvance();
  };

  const clearAutoRoundTimer = () => {
    if (autoRoundTimer !== null) {
      window.clearTimeout(autoRoundTimer);
      autoRoundTimer = null;
    }
  };

  const scheduleAutoRoundAdvance = () => {
    clearAutoRoundTimer();
    const autoStep = getAutoRoundEndAction(ui.state);
    if (!autoStep) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const delay =
      autoStep.action.type === 'START_NEXT_ROUND'
        ? reduced
          ? 360
          : autoStep.delayMs
        : reduced
          ? 60
          : autoStep.delayMs;
    autoRoundTimer = window.setTimeout(() => {
      autoRoundTimer = null;
      const latest = getAutoRoundEndAction(ui.state);
      if (!latest || latest.action.type !== autoStep.action.type) return;
      dispatch(latest.action);
    }, delay);
  };

  const dispatch = (action: BattleAction) => {
    clearAutoRoundTimer();
    const snapshot = captureBoardSnapshot();
    try {
      const outcome = onAction(action);
      commitOutcome(outcome, snapshot, action);
    } catch (error) {
      if (!(error instanceof BattleActionError || error instanceof RangeError)) {
        throw error;
      }
      setTransientError(formatBattleActionError(error));
      render();
    }
  };

  const {
    handleClick,
    handleDragStart,
    handleDragEnd,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    handleImageError,
  } = createBattleInteractionHandlers({
    root,
    ui,
    render,
    dispatch,
    setTransientError,
    onExit,
    onRematch,
  });

  root.addEventListener('error', handleImageError, true);
  root.addEventListener('click', handleClick);
  root.addEventListener('dragstart', handleDragStart);
  root.addEventListener('dragend', handleDragEnd);
  root.addEventListener('dragover', handleDragOver);
  root.addEventListener('dragleave', handleDragLeave);
  root.addEventListener('drop', handleDrop);
  render();
  scheduleAutoRoundAdvance();

  return {
    update(nextState) {
      clearAutoRoundTimer();
      ui.state = createBattleView(nextState, 'player');
      ui.selectedCardUid = null;
      ui.selection = null;
      ui.bribeSelection = null;
      ui.inspectedHiddenOrder = null;
      ui.errorMessage = '';
      render();
      scheduleAutoRoundAdvance();
    },
    applyOutcome(outcome, action) {
      if (action?.type === 'FIRE_ARTILLERY' && action.actor === 'ai') {
        const intercepted =
          ui.state.sides.player.fortification !== null &&
          !action.targetFortification;
        animateArtilleryShot(
          root,
          action.sourceCardUid,
          action.cardUid ?? null,
          {
            intercepted,
            directFortification: action.targetFortification === true,
            directHiddenOrder: action.targetHiddenOrder === true,
            targetSide: 'player',
          },
        );
      }
      const snapshot = captureBoardSnapshot();
      commitOutcome(outcome, snapshot, action);
    },
    destroy() {
      clearAutoRoundTimer();
      if (errorTimer !== null) {
        window.clearTimeout(errorTimer);
        errorTimer = null;
      }
      if (noticeTimer !== null) {
        window.clearTimeout(noticeTimer);
        noticeTimer = null;
      }
      destroyBattleBannerQueue(root);
      root.removeEventListener('click', handleClick);
      root.removeEventListener('dragstart', handleDragStart);
      root.removeEventListener('dragend', handleDragEnd);
      root.removeEventListener('dragover', handleDragOver);
      root.removeEventListener('dragleave', handleDragLeave);
      root.removeEventListener('drop', handleDrop);
      root.removeEventListener('error', handleImageError, true);
      root.replaceChildren();
    },
  };
}
