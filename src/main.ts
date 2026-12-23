import './ui/styles.css';
import './ui/styles-mobile.css';
import { chooseAiAction, chooseReconCardUid } from './ai/engine-ai';
import {
  advanceCampaignAiTurnStep,
  createCampaignAiTurn,
  type CampaignAiMovement,
  type CampaignAiTurnSession,
} from './ai/campaign-ai';
import { CAMPAIGN_PROVINCES } from './content/campaign';
import { FACTION_DEFINITIONS } from './content/factions';
import { getMatchWinner, type BattleState } from './game/battle';
import { BattleSession } from './game/battle-session';
import type { BattleView } from './game/battle-view';
import {
  createCampaignState,
  chooseCampaignReward,
  beginCampaignSiege,
  getCampaignSiege,
  moveCampaignArmy,
  resolveCampaignBattle,
  selectCampaignArmy,
  setCampaignHistoricalSwaps,
  type CampaignBattle,
  type CampaignDifficulty,
  type CampaignHistoricalSwaps,
  type CampaignPlayableFactionId,
  type CampaignSeason,
  type CampaignStartMode,
  type CampaignState,
} from './game/campaign';
import {
  createCampaignBattleOptions,
  createStandardBattleState,
  type StandardBattleOptions,
} from './game/battle-setup';
import {
  CAMPAIGN_SAVE_KEY,
  clearBattleState,
  loadCampaign,
  loadBattleState,
  saveBattleState,
  saveCampaign,
} from './save/campaign-save';
import {
  mountBattleScreen,
  type BattleScreenController,
} from './ui/battle-screen';
import {
  mountCampaignDeckDraft,
  type CampaignDeckDraftController,
} from './ui/campaign-deck-draft';
import {
  mountCampaignScreen,
  type CampaignScreenController,
} from './ui/campaign-screen';
import { getGraphicUrl, preloadBattleArtwork } from './ui/artwork';
import {
  isMusicEnabled,
  setMusicEnabled,
  startFactionMusic,
  stopFactionMusic,
} from './audio/music';
import {
  mountBattleSetupScreen,
  type BattleSetupScreenController,
} from './ui/battle-setup-screen';

const appRoot = document.querySelector<HTMLElement>('#app');
if (!appRoot) throw new Error('Missing application root element.');
const root: HTMLElement = appRoot;
const playableFactions: CampaignPlayableFactionId[] = [
  'poland',
  'france',
  'spain',
  'ottoman',
];
const campaignDifficulties: CampaignDifficulty[] = [
  'easy',
  'normal',
  'hard',
  'legend',
];
const campaignSeasons: CampaignSeason[] = [
  'spring',
  'summer',
  'autumn',
  'winter',
];
const campaignStartModes: CampaignStartMode[] = ['historical', 'random'];
const campaignDifficultyLabels: Record<CampaignDifficulty, string> = {
  easy: 'Łatwy',
  normal: 'Normalny',
  hard: 'Trudny',
  legend: 'Legendarny',
};
const campaignSeasonLabels: Record<CampaignSeason, string> = {
  spring: 'Wiosna',
  summer: 'Lato',
  autumn: 'Jesień',
  winter: 'Zima',
};
let battleController: BattleScreenController | null = null;
let battleSetupController: BattleSetupScreenController | null = null;
let campaignController: CampaignScreenController | null = null;
let campaignDeckDraftController: CampaignDeckDraftController | null = null;
let campaignState: CampaignState | null = null;
let campaignAiStepTimer: number | null = null;
let campaignMovementHistory: CampaignAiMovement[] = [];
let pendingCampaignBattle: {
  baseState: CampaignState;
  battleState: CampaignState;
  battle: CampaignBattle;
  session?: CampaignAiTurnSession;
} | null = null;
const menuArtworkIds = FACTION_DEFINITIONS
  .filter((faction) => isOption(playableFactions, faction.id))
  .map((faction) => faction.heroArt);

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character] ?? character;
  });
}

function displayError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isOption<T extends string>(
  options: readonly T[],
  value: unknown,
): value is T {
  return typeof value === 'string' && options.some((option) => option === value);
}

function renderMainMenu(): void {
  if (campaignAiStepTimer !== null) {
    window.clearTimeout(campaignAiStepTimer);
    campaignAiStepTimer = null;
  }
  campaignMovementHistory = [];
  stopFactionMusic();
  battleController?.destroy();
  battleController = null;
  battleSetupController?.destroy();
  battleSetupController = null;
  campaignController?.destroy();
  campaignController = null;
  let savedCampaignExists = false;
  let savedBattleExists = false;
  let saveError = '';
  try {
    savedCampaignExists = loadCampaign(localStorage) !== null;
    savedBattleExists = loadBattleState(localStorage) !== null;
  } catch (error) {
    saveError = displayError(error);
  }
  root.innerHTML = `
    <section id="mainMenu" class="main-menu" style="--menu-art: url('${escapeHtml(getGraphicUrl('bg_menu_europe'))}')">
      <div class="main-menu-wrap">
        <div class="hero-crest">
          <div class="studio-pill">QFL Studio • Europa XVII wieku</div>
          <img class="menu-logo-main" src="${escapeHtml(getGraphicUrl('logo_sim'))}" alt="Szablą i muszkietem">
          <p>Taktyczna karcianka czterech mocarstw z kampanią podboju Europy i Azji Mniejszej.</p>
        </div>
        <div class="banner-showcase" aria-label="Cztery mocarstwa">
          ${menuArtworkIds.map((artworkId) => `<div class="showcase-mini"><img src="${escapeHtml(getGraphicUrl(artworkId))}" alt=""></div>`).join('')}
        </div>
        <div class="main-menu-buttons">
          <button type="button" class="menu-btn primary" data-action="start-game">⚔️ Rozpocznij rozgrywkę</button>
          <button type="button" class="menu-btn secondary" data-action="start-campaign">🗺️ Nowa kampania</button>
          ${savedCampaignExists ? '<button type="button" class="menu-btn secondary" data-action="resume-campaign">💾 Wznów kampanię</button>' : ''}
          ${savedBattleExists ? '<button type="button" class="menu-btn secondary" data-action="resume-battle">💾 Wznów bitwę</button>' : ''}
        </div>
        <p class="menu-footer-note">Polska • Francja • Hiszpania • Osmanowie</p>
        ${saveError ? `<p class="ui-error" role="alert">${escapeHtml(saveError)}</p>` : ''}
      </div>
    </section>`;
}

function renderBattleSetup(): void {
  battleController?.destroy();
  battleController = null;
  battleSetupController?.destroy();
  battleSetupController = mountBattleSetupScreen(root, {
    onStart: (selection) => {
      const options: StandardBattleOptions = {
        playerFactionId: selection.playerFactionId,
        playerLeaderId: selection.playerLeaderId,
        terrainId: selection.terrainId,
        season: selection.season,
        ...(selection.aiFactionId ? { aiFactionId: selection.aiFactionId } : {}),
      };
      startBattle(options, undefined, undefined, selection.boardId);
    },
    onMenu: renderMainMenu,
  });
}

function renderCampaignSetup(): void {
  const factions = FACTION_DEFINITIONS.filter(
    (faction) => isOption(playableFactions, faction.id),
  );
  const factionOptions = factions
    .map(
      (faction) =>
        `<option value="${escapeHtml(faction.id)}">${escapeHtml(faction.name)}</option>`,
    )
    .join('');
  const difficultyOptions = campaignDifficulties
    .map(
      (difficulty) =>
        `<option value="${difficulty}"${difficulty === 'normal' ? ' selected' : ''}>${campaignDifficultyLabels[difficulty]}</option>`,
    )
    .join('');
  const seasonOptions = campaignSeasons
    .map(
      (season) =>
        `<option value="${season}"${season === 'spring' ? ' selected' : ''}>${campaignSeasonLabels[season]}</option>`,
    )
    .join('');
  const startOptions = campaignStartModes
    .map(
      (mode) =>
        `<option value="${mode}"${mode === 'historical' ? ' selected' : ''}>${mode === 'historical' ? 'Historyczny' : 'Losowy'}</option>`,
    )
    .join('');
  root.innerHTML = `
    <section class="campaign-screen campaign-setup" style="--campaign-map-art: url('${escapeHtml(getGraphicUrl('bg_camp_europe'))}')">
      <form class="campaign-panel campaign-setup-form" id="campaignSetupForm">
        <h1>Nowa kampania</h1>
        <label>Nacja <select name="factionId" id="campaignFaction">${factionOptions}</select></label>
        <label>Dowódca <select name="leaderId" id="campaignLeader"></select></label>
        <label>Scenariusz <select name="startMode">${startOptions}</select></label>
        <label>Pora roku <select name="startingSeason">${seasonOptions}</select></label>
        <label>Trudność <select name="difficulty">${difficultyOptions}</select></label>
        <button type="submit" class="menu-btn primary">Rozpocznij kampanię</button>
        <button type="button" class="menu-btn" data-action="campaign-setup-cancel">Menu</button>
      </form>
    </section>`;
  updateCampaignLeaders();
}

function updateCampaignLeaders(): void {
  const factionSelect =
    root.querySelector<HTMLSelectElement>('#campaignFaction');
  const leaderSelect =
    root.querySelector<HTMLSelectElement>('#campaignLeader');
  if (!factionSelect || !leaderSelect) return;
  const faction = FACTION_DEFINITIONS.find(
    (candidate) => candidate.id === factionSelect.value,
  );
  if (!faction) throw new RangeError(`Unknown campaign faction: ${factionSelect.value}`);
  leaderSelect.innerHTML = faction.leaders
    .map(
      (leader, index) =>
        `<option value="${index}">${escapeHtml(leader.name.split(' — ')[0] ?? leader.name)}</option>`,
    )
    .join('');
}

function createSeed(): number {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  const seed = values[0];
  if (seed === undefined) throw new RangeError('Could not generate a game seed');
  return seed;
}

function showSaveError(error: unknown): void {
  const message = document.createElement('p');
  message.className = 'ui-error campaign-save-error';
  message.setAttribute('role', 'alert');
  message.textContent = displayError(error);
  root.prepend(message);
}

function selectNextCampaignArmy(state: CampaignState): CampaignState {
  if (state.isOver || state.pendingReward) return state;
  const playerArmies = state.armies[state.playerFactionId];
  const selectedArmy = playerArmies.find(
    (army) => army.id === state.selectedArmyId,
  );
  if (selectedArmy && !selectedArmy.movedThisTurn) return state;
  const nextArmy = playerArmies.find((army) => !army.movedThisTurn);
  return { ...state, selectedArmyId: nextArmy?.id ?? null };
}

function persistCampaign(state: CampaignState): string | null {
  try {
    saveCampaign(localStorage, state);
    return null;
  } catch (error) {
    return displayError(error);
  }
}

function showCampaign(
  state: CampaignState,
  persist = true,
  activeMovement?: CampaignAiMovement,
  aiTurnActive = false,
): void {
  state = selectNextCampaignArmy(state);
  campaignState = state;
  const saveError = persist ? persistCampaign(state) : null;
  battleController?.destroy();
  battleController = null;
  campaignDeckDraftController?.destroy();
  campaignDeckDraftController = null;
  campaignController?.destroy();
  campaignController = mountCampaignScreen(root, state, {
    onSelectArmy: (armyId) => {
      if (!campaignState) return;
      showCampaign(selectCampaignArmy(campaignState, armyId));
    },
    onMove: (targetProvinceId) => {
      if (!campaignState?.selectedArmyId) return;
      const result = moveCampaignArmy(
        campaignState,
        campaignState.selectedArmyId,
        targetProvinceId,
      );
      if (result.type === 'battle') {
        pendingCampaignBattle = {
          baseState: campaignState,
          battleState: result.state,
          battle: result.battle,
        };
        renderCampaignBattleChoice();
      } else {
        showCampaign(result.state);
      }
    },
    onEndYear: () => {
      if (!campaignState) return;
      campaignMovementHistory = [];
      const session = createCampaignAiTurn(campaignState);
      advanceAiCampaign(session);
    },
    onChooseReward: (cardId) => {
      if (!campaignState) return;
      showCampaign(chooseCampaignReward(campaignState, cardId));
    },
    onMenu: renderMainMenu,
  }, {
    aiTurnActive,
    activeMovement,
    movementHistory: campaignMovementHistory,
  });
  if (saveError) showSaveError(saveError);
}

function renderCampaignBattleChoice(): void {
  if (!pendingCampaignBattle) return;
  campaignDeckDraftController?.destroy();
  campaignDeckDraftController = null;
  campaignController?.destroy();
  campaignController = null;
  const { battle } = pendingCampaignBattle;
  const targetName =
    CAMPAIGN_PROVINCES.find(
      (province) => province.id === battle.targetProvinceId,
    )?.name ?? battle.targetProvinceId;
  const activeSiege = getCampaignSiege(
    pendingCampaignBattle.baseState,
    battle.targetProvinceId,
  );
  const siegeLabel =
    activeSiege?.armyId === battle.attackerArmyId
      ? '⏳ Kontynuuj oblężenie (Głód)'
      : '🏰 Oblegaj miasto (Głód)';
  root.innerHTML = `
    <section class="campaign-screen" style="--campaign-map-art: url('${escapeHtml(getGraphicUrl('bg_camp_europe'))}')">
      <div class="campaign-panel campaign-battle-choice" role="dialog" aria-modal="true" aria-labelledby="campaignBattleTitle">
        <h1 id="campaignBattleTitle">Cel: ${escapeHtml(targetName)}</h1>
        <p>Wybierz szturm albo oblężenie.</p>
        <button type="button" class="menu-btn primary" data-action="campaign-storm">⚔️ Szturm!</button>
        <button type="button" class="menu-btn" data-action="campaign-siege">${escapeHtml(siegeLabel)}</button>
        <button type="button" class="menu-btn" data-action="campaign-cancel">Cofnij</button>
      </div>
    </section>`;
}

function finishCampaignBattle(
  battle: CampaignBattle,
  state: BattleState | BattleView,
  playerIsAttacker: boolean,
  session?: CampaignAiTurnSession,
): void {
  if (!campaignState) throw new Error('Campaign state is missing');
  const matchWinner = getMatchWinner(state);
  const attackerWon =
    matchWinner === 'draw'
      ? 'draw'
      : (matchWinner === 'player') === playerIsAttacker
        ? 'attacker'
        : 'defender';
  const updated = resolveCampaignBattle(
    session?.state ?? campaignState,
    battle,
    attackerWon,
  );
  if (session) {
    const lastMovement = campaignMovementHistory.at(-1);
    if (
      lastMovement?.outcome === 'attack' &&
      lastMovement.armyId === battle.attackerArmyId &&
      lastMovement.toProvinceId === battle.targetProvinceId
    ) {
      campaignMovementHistory = [
        ...campaignMovementHistory.slice(0, -1),
        {
          ...lastMovement,
          outcome:
            attackerWon === 'attacker'
              ? 'conquest'
              : attackerWon === 'draw'
                ? 'draw'
                : 'repelled',
        },
      ];
    }
    advanceAiCampaign({ ...session, state: updated });
  } else {
    showCampaign(updated);
  }
}

function renderCampaignDeckDraft(): void {
  if (!pendingCampaignBattle || !campaignState) return;
  campaignController?.destroy();
  campaignController = null;
  campaignDeckDraftController?.destroy();
  campaignDeckDraftController = mountCampaignDeckDraft(
    root,
    campaignState,
    pendingCampaignBattle.battle,
    {
      onConfirm: (swaps: CampaignHistoricalSwaps) => {
        const pending = pendingCampaignBattle;
        if (!pending || !campaignState) return;
        const updated = setCampaignHistoricalSwaps(campaignState, swaps);
        pendingCampaignBattle = null;
        showCampaign(updated);
        startCampaignBattle(
          pending.battle,
          pending.session ? { ...pending.session, state: updated } : undefined,
        );
      },
      onCancel: () => {
        const pending = pendingCampaignBattle;
        if (pending?.session) {
          pendingCampaignBattle = null;
          showCampaign(pending.battleState);
          startCampaignBattle(pending.battle, pending.session);
        } else {
          renderCampaignBattleChoice();
        }
      },
    },
  );
}

function startCampaignBattle(
  battle: CampaignBattle,
  session?: CampaignAiTurnSession,
): void {
  if (!campaignState) throw new Error('Campaign state is missing');
  const playerIsAttacker =
    battle.attackerFactionId === campaignState.playerFactionId;
  const targetName =
    CAMPAIGN_PROVINCES.find(
      (province) => province.id === battle.targetProvinceId,
    )?.name ?? battle.targetProvinceId;
  const isSiegeOrAssault =
    battle.terrainId === 'fortress' ||
    getCampaignSiege(campaignState, battle.targetProvinceId) !== null;
  const options = createCampaignBattleOptions(
    battle,
    campaignState.playerFactionId,
    campaignState.historicalSwaps,
    campaignState.season,
    isSiegeOrAssault,
  );
  startBattle(
    options,
    (state) => finishCampaignBattle(battle, state, playerIsAttacker, session),
    'Powrót do Kampanii',
    undefined,
    `Bitwa kampanijna o ${targetName} · ${campaignState.year}`,
  );
}

function advanceAiCampaign(session: CampaignAiTurnSession): void {
  const result = advanceCampaignAiTurnStep(session);
  if (result.type === 'movement') {
    campaignState = result.session.state;
    campaignMovementHistory.push(result.movement);
    showCampaign(result.session.state, false, result.movement, true);
    campaignAiStepTimer = window.setTimeout(() => {
      campaignAiStepTimer = null;
      if (result.battle) {
        pendingCampaignBattle = {
          baseState: campaignState ?? result.session.state,
          battleState: result.session.state,
          battle: result.battle,
          session: result.session,
        };
        renderCampaignDeckDraft();
      } else {
        advanceAiCampaign(result.session);
      }
    }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 300 : 1050);
    return;
  }
  showCampaign(result.state);
}

function startBattle(
  options: StandardBattleOptions = {},
  onComplete?: (state: BattleView) => void,
  exitLabel = 'Powrót do Menu Głównego',
  boardId?: string,
  battleContext = '',
  restoredState?: BattleState,
): void {
  campaignController?.destroy();
  campaignController = null;
  battleSetupController?.destroy();
  battleSetupController = null;
  battleController?.destroy();
  const session = new BattleSession(
    restoredState ?? createStandardBattleState(createSeed(), options),
  );
  const persistSession = (): void => {
    session.persistWith((authoritativeState) => {
      saveBattleState(localStorage, authoritativeState);
      if (campaignState) {
        saveCampaign(localStorage, campaignState, Date.now(), authoritativeState);
      }
    });
  };
  persistSession();
  let aiTurnTimer: number | null = null;
  let aiStepCount = 0;
  let destroyed = false;

  const clearAiTimer = (): void => {
    if (aiTurnTimer !== null) {
      window.clearTimeout(aiTurnTimer);
      aiTurnTimer = null;
    }
  };

  const scheduleNextAiStep = (isFollowUpStep = false): void => {
    clearAiTimer();
    if (
      destroyed ||
      session.activePlayer !== 'ai' ||
      session.phase !== 'AI_TURN'
    ) {
      aiStepCount = 0;
      return;
    }
    if (aiStepCount >= 256) {
      throw new RangeError('AI turn exceeded 256 actions');
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const playerPassed = session.isSidePassed('player');
    const delay = reduced
      ? 160
      : playerPassed
        ? 520
        : isFollowUpStep
          ? 600
          : 780;
    aiTurnTimer = window.setTimeout(() => {
      aiTurnTimer = null;
      if (
        destroyed ||
        session.activePlayer !== 'ai' ||
        session.phase !== 'AI_TURN'
      ) {
        return;
      }
      aiStepCount += 1;
      const { action: aiAction, outcome: aiOutcome } =
        session.stepAi(chooseAiAction);
      persistSession();
      battleController?.applyOutcome(aiOutcome, aiAction);
      scheduleNextAiStep(true);
    }, delay);
  };

  const initialView = session.getView('player');
  const rawController = mountBattleScreen(
    root,
    initialView,
    (action) => {
      clearAiTimer();
      const outcome =
        action.type === 'SUBMIT_RECON' && action.actor === 'player'
          ? session.resolveRecon(action.cardUid, chooseReconCardUid)
          : session.dispatch(action);
      persistSession();
      aiStepCount = 0;
      scheduleNextAiStep(false);
      return outcome;
    },
    (finalView) => {
      battleController?.destroy();
      battleController = null;
      if (finalView.phase === 'MATCH_END') {
        clearBattleState(localStorage);
        if (onComplete) onComplete(finalView);
        else renderMainMenu();
      } else {
        // Mid-battle exit: preserve saved battle state for resume
        renderMainMenu();
      }
    },
    exitLabel,
    boardId,
    battleContext,
    () => {
      battleController?.destroy();
      battleController = null;
      clearBattleState(localStorage);
      startBattle(options, onComplete, exitLabel, boardId, battleContext);
    },
  );

  // Preload battle deck & portrait graphics with a progress bar (max 3s)
  const preloadIds: string[] = [
    `emblem_${initialView.sides.player.factionId}`,
    `emblem_${initialView.sides.ai.factionId}`,
    ...initialView.sides.player.hand.map((c) => c.definitionId),
    ...initialView.sides.player.deck.map((c) => c.definitionId),
    ...initialView.sides.player.grave.map((c) => c.definitionId),
    ...(['close', 'ranged', 'siege'] as const).flatMap((row) => [
      ...initialView.sides.player.board[row].map((c) => c.definitionId),
      ...initialView.sides.ai.board[row].map((c) => c.definitionId),
    ]),
  ];
  const preloadOverlay = document.createElement('div');
  preloadOverlay.className = 'battle-preload-overlay';
  preloadOverlay.setAttribute('role', 'status');
  preloadOverlay.setAttribute('aria-live', 'polite');
  preloadOverlay.innerHTML =
    '<div class="battle-preload-card"><strong>Ładowanie kart…</strong><div class="battle-preload-track"><span class="battle-preload-fill" style="width:0%"></span></div><span class="battle-preload-count">0%</span></div>';
  root.append(preloadOverlay);
  const fillEl = preloadOverlay.querySelector<HTMLElement>('.battle-preload-fill');
  const countEl = preloadOverlay.querySelector<HTMLElement>('.battle-preload-count');
  void preloadBattleArtwork(
    preloadIds,
    (loaded, total) => {
      const pct = total > 0 ? Math.round((loaded / total) * 100) : 100;
      if (fillEl) fillEl.style.width = `${pct}%`;
      if (countEl) countEl.textContent = `${pct}%`;
    },
    3000,
  ).then(() => {
    preloadOverlay.remove();
  });

  battleController = {
    ...rawController,
    destroy() {
      destroyed = true;
      preloadOverlay.remove();
      clearAiTimer();
      rawController.destroy();
    },
  };
  scheduleNextAiStep(false);
  startMusicForFaction(session.getFactionId('player'));
}

function showMusicError(error: unknown): void {
  const errorName =
    typeof error === 'object' && error !== null && 'name' in error
      ? String(error.name)
      : '';
  const message =
    errorName === 'NotAllowedError'
      ? 'Odtwarzanie muzyki zostało zablokowane. Kliknij ikonę muzyki, aby spróbować ponownie.'
      : errorName === 'NotSupportedError'
        ? 'Nie można odtworzyć muzyki. Przeglądarka nie obsługuje tego formatu pliku.'
        : 'Nie udało się odtworzyć muzyki. Spróbuj włączyć ją ponownie.';
  root.querySelectorAll<HTMLElement>('.music-status').forEach((status) => {
    status.textContent = message;
  });
  console.error('Faction music playback failed', error);
}

function startMusicForFaction(factionId: string): void {
  try {
    void startFactionMusic(factionId)
      .then(() => {
        root.querySelectorAll<HTMLElement>('.music-status').forEach((status) => {
          status.textContent = '';
        });
      })
      .catch(showMusicError);
  } catch (error) {
    showMusicError(error);
  }
}

function updateMusicButtons(): void {
  const enabled = isMusicEnabled();
  root.querySelectorAll<HTMLButtonElement>('[data-action="music-toggle"]').forEach((button) => {
    const label = enabled ? 'Wycisz muzykę' : 'Włącz muzykę';
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-pressed', String(enabled));
    button.title = label;
    button.textContent = enabled ? '♫' : '🔇';
  });
}

function toggleMusic(): void {
  void setMusicEnabled(!isMusicEnabled())
    .then(() => {
      root.querySelectorAll<HTMLElement>('.music-status').forEach((status) => {
        status.textContent = '';
      });
    })
    .catch(showMusicError);
  updateMusicButtons();
}

function handleClick(event: MouseEvent): void {
  if (!(event.target instanceof Element)) return;
  if (event.target.closest('[data-action="music-toggle"]')) {
    toggleMusic();
  } else if (event.target.closest('[data-action="campaign-storm"]')) {
    const pending = pendingCampaignBattle;
    if (!pending) return;
    showCampaign(pending.battleState);
    renderCampaignDeckDraft();
  } else if (event.target.closest('[data-action="campaign-siege"]')) {
    const pending = pendingCampaignBattle;
    if (!pending) return;
    pendingCampaignBattle = null;
    showCampaign(
      beginCampaignSiege(
        pending.baseState,
        pending.battle.attackerArmyId,
        pending.battle.targetProvinceId,
      ),
    );
  } else if (event.target.closest('[data-action="campaign-cancel"]')) {
    const pending = pendingCampaignBattle;
    pendingCampaignBattle = null;
    if (pending) showCampaign(pending.baseState);
  } else if (event.target.closest('[data-action="start-game"]')) {
    renderBattleSetup();
  } else if (event.target.closest('[data-action="start-campaign"]')) {
    renderCampaignSetup();
  } else if (event.target.closest('[data-action="resume-battle"]')) {
    try {
      const savedBattle = loadBattleState(localStorage);
      if (!savedBattle) throw new RangeError('Nie znaleziono zapisu bitwy');
      startBattle({}, undefined, 'Powrót do Menu Głównego', undefined, '', savedBattle);
    } catch (error) { showSaveError(error); }
  } else if (event.target.closest('[data-action="resume-campaign"]')) {
    try {
      const loaded = loadCampaign(localStorage);
      if (!loaded) {
        throw new RangeError(`No campaign save found at ${CAMPAIGN_SAVE_KEY}`);
      }
      showCampaign(loaded, false);
      startMusicForFaction(loaded.playerFactionId);
    } catch (error) {
      showSaveError(error);
    }
  } else if (event.target.closest('[data-action="campaign-setup-cancel"]')) {
    renderMainMenu();
  }
}

root.addEventListener('change', (event) => {
  if (
    event.target instanceof HTMLSelectElement &&
    event.target.id === 'campaignFaction'
  ) {
    updateCampaignLeaders();
  }
});
root.addEventListener('submit', (event) => {
  if (!(event.target instanceof HTMLFormElement) || event.target.id !== 'campaignSetupForm') {
    return;
  }
  event.preventDefault();
  const formData = new FormData(event.target);
  const factionId = formData.get('factionId');
  const leaderIndex = Number(formData.get('leaderId'));
  const startMode = formData.get('startMode');
  const startingSeason = formData.get('startingSeason');
  const difficulty = formData.get('difficulty');
  if (
    typeof factionId !== 'string' ||
    !isOption(playableFactions, factionId) ||
    !Number.isInteger(leaderIndex) ||
    typeof startMode !== 'string' ||
    !isOption(campaignStartModes, startMode) ||
    typeof startingSeason !== 'string' ||
    !isOption(campaignSeasons, startingSeason) ||
    typeof difficulty !== 'string' ||
    !isOption(campaignDifficulties, difficulty)
  ) {
    throw new RangeError('Invalid campaign setup selection');
  }
  const state = createCampaignState(createSeed(), {
    playerFactionId: factionId,
    leaderIndex,
    startMode,
    startingSeason,
    difficulty,
  });
  campaignMovementHistory = [];
  showCampaign(state);
  startMusicForFaction(state.playerFactionId);
});
root.addEventListener('click', handleClick);
renderMainMenu();
