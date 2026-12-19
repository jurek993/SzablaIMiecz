import './ui/styles.css';
import { chooseAiAction } from './ai/engine-ai';
import {
  advanceCampaignAiTurn,
  createCampaignAiTurn,
  type CampaignAiTurnSession,
} from './ai/campaign-ai';
import { CAMPAIGN_PROVINCES } from './content/campaign';
import { FACTION_DEFINITIONS } from './content/factions';
import {
  applyBattleAction,
  getMatchWinner,
  type BattleEvent,
  type BattleState,
} from './game/battle';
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
  createStandardBattleState,
  type StandardBattleOptions,
} from './game/battle-setup';
import {
  CAMPAIGN_SAVE_KEY,
  loadCampaign,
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
let battleController: BattleScreenController | null = null;
let campaignController: CampaignScreenController | null = null;
let campaignDeckDraftController: CampaignDeckDraftController | null = null;
let campaignState: CampaignState | null = null;
let pendingCampaignBattle: {
  baseState: CampaignState;
  battleState: CampaignState;
  battle: CampaignBattle;
} | null = null;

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
  battleController?.destroy();
  battleController = null;
  campaignController?.destroy();
  campaignController = null;
  let savedCampaignExists = false;
  let saveError = '';
  try {
    savedCampaignExists = loadCampaign(localStorage) !== null;
  } catch (error) {
    saveError = displayError(error);
  }
  root.innerHTML = `
    <section id="mainMenu" class="main-menu">
      <div class="main-menu-panel">
        <h1>Szablą i muszkietem</h1>
        <button type="button" class="menu-btn primary" data-action="start-game">
          ⚔️ Rozpocznij rozgrywkę
        </button>
        <button type="button" class="menu-btn" data-action="start-campaign">
          🗺️ Nowa kampania
        </button>
        ${savedCampaignExists ? '<button type="button" class="menu-btn" data-action="resume-campaign">Wznów kampanię</button>' : ''}
        ${saveError ? `<p class="ui-error" role="alert">${escapeHtml(saveError)}</p>` : ''}
      </div>
    </section>`;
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
        `<option value="${difficulty}"${difficulty === 'normal' ? ' selected' : ''}>${difficulty}</option>`,
    )
    .join('');
  const seasonOptions = campaignSeasons
    .map(
      (season) =>
        `<option value="${season}"${season === 'spring' ? ' selected' : ''}>${season}</option>`,
    )
    .join('');
  const startOptions = campaignStartModes
    .map(
      (mode) =>
        `<option value="${mode}"${mode === 'historical' ? ' selected' : ''}>${mode === 'historical' ? 'Historyczny' : 'Losowy'}</option>`,
    )
    .join('');
  root.innerHTML = `
    <section class="campaign-screen campaign-setup">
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

function persistCampaign(state: CampaignState): string | null {
  try {
    saveCampaign(localStorage, state);
    return null;
  } catch (error) {
    return displayError(error);
  }
}

function showCampaign(state: CampaignState, persist = true): void {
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
      const session = createCampaignAiTurn(campaignState);
      advanceAiCampaign(session);
    },
    onChooseReward: (cardId) => {
      if (!campaignState) return;
      showCampaign(chooseCampaignReward(campaignState, cardId));
    },
    onMenu: renderMainMenu,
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
    <section class="campaign-screen">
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
  state: BattleState,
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
        startCampaignBattle(pending.battle);
      },
      onCancel: renderCampaignBattleChoice,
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
  const options: StandardBattleOptions = playerIsAttacker
    ? {
        playerFactionId: battle.attackerFactionId,
        aiFactionId: battle.defenderFactionId,
        playerLeaderId: battle.attackerLeaderId,
        aiLeaderId: battle.defenderLeaderId,
        playerDeckSize: battle.attackerDeckSize,
        aiDeckSize: battle.defenderDeckSize,
        playerHistoricalSwaps: campaignState.historicalSwaps,
        aiNoHeroes: !battle.defenderHasArmy,
        terrainId: battle.terrainId,
        season: campaignState.season,
      }
    : {
        playerFactionId: battle.defenderFactionId,
        aiFactionId: battle.attackerFactionId,
        playerLeaderId: battle.defenderLeaderId,
        aiLeaderId: battle.attackerLeaderId,
        playerDeckSize: battle.defenderDeckSize,
        aiDeckSize: battle.attackerDeckSize,
        playerHistoricalSwaps: campaignState.historicalSwaps,
        playerNoHeroes: !battle.defenderHasArmy,
        terrainId: battle.terrainId,
        season: campaignState.season,
      };
  startBattle(
    options,
    (state) => finishCampaignBattle(battle, state, playerIsAttacker, session),
    'Powrót do Kampanii',
  );
}

function advanceAiCampaign(session: CampaignAiTurnSession): void {
  const result = advanceCampaignAiTurn(session);
  if (result.type === 'battle') {
    campaignState = result.session.state;
    startCampaignBattle(result.battle, result.session);
    return;
  }
  showCampaign(result.state);
}

function startBattle(
  options: StandardBattleOptions = {},
  onComplete?: (state: BattleState) => void,
  exitLabel = 'Powrót do Menu Głównego',
): void {
  campaignController?.destroy();
  campaignController = null;
  battleController?.destroy();
  let state = createStandardBattleState(createSeed(), options);
  battleController = mountBattleScreen(
    root,
    state,
    (action) => {
      const events: BattleEvent[] = [];
      let result = applyBattleAction(state, action);
      state = result.state;
      events.push(...result.events);
      let aiActions = 0;
      while (state.activePlayer === 'ai' && state.phase === 'AI_TURN') {
        if (aiActions >= 256) {
          throw new RangeError('AI turn exceeded 256 actions');
        }
        aiActions++;
        result = applyBattleAction(
          state,
          chooseAiAction(state, 'ai'),
        );
        state = result.state;
        events.push(...result.events);
      }
      return { state, events };
    },
    (finalState) => {
      battleController?.destroy();
      battleController = null;
      if (onComplete) onComplete(finalState);
      else renderMainMenu();
    },
    exitLabel,
  );
}

function handleClick(event: MouseEvent): void {
  if (!(event.target instanceof Element)) return;
  if (event.target.closest('[data-action="campaign-storm"]')) {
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
    if (pending) showCampaign(pending.baseState, false);
  } else if (event.target.closest('[data-action="start-game"]')) {
    startBattle();
  } else if (event.target.closest('[data-action="start-campaign"]')) {
    renderCampaignSetup();
  } else if (event.target.closest('[data-action="resume-campaign"]')) {
    try {
      const loaded = loadCampaign(localStorage);
      if (!loaded) {
        throw new RangeError(`No campaign save found at ${CAMPAIGN_SAVE_KEY}`);
      }
      showCampaign(loaded, false);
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
  showCampaign(
    createCampaignState(createSeed(), {
      playerFactionId: factionId,
      leaderIndex,
      startMode,
      startingSeason,
      difficulty,
    }),
  );
});
root.addEventListener('click', handleClick);
renderMainMenu();
