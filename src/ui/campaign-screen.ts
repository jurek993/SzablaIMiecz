import {
  CAMPAIGN_EDGES,
  CAMPAIGN_PROVINCES,
  type CampaignProvinceFactionId,
} from '../content/campaign';
import { CAMPAIGN_TERRITORY_GRID } from '../content/campaign-territory-grid';
import { CARD_DEFINITIONS } from '../content/cards';
import { CARD_NOTES } from '../content/card-notes';
import { FACTION_DEFINITIONS } from '../content/factions';
import {
  CAMPAIGN_MOVEMENT_POINTS,
  CAMPAIGN_RELIEF_COST,
  CAMPAIGN_RELIEF_LABEL,
  CAMPAIGN_TRUCE_YEARS,
  campaignCardShop,
  campaignRoutes,
  campaignStandings,
  campaignPoints,
  campaignIncome,
  CAMPAIGN_ECONOMY,
  CAMPAIGN_CAPITALS,
  getAvailableCampaignMoves,
  getCampaignDiplomacy,
  type CampaignFactionId,
  type CampaignPlayableFactionId,
  type CampaignState,
} from '../game/campaign';
import type { CampaignAiMovement } from '../ai/campaign-ai';
import { isMusicEnabled } from '../audio/music';
import { getGraphicUrl, getOptionalGraphicUrl } from './artwork';
import { campaignUnitArt, campaignUnitName } from './campaign-animations';
import {
  campaignTerritoryCells,
  campaignTerritoryColors,
  territoryFactionId,
} from './campaign-territory';
import {
  mountCampaignMap3d,
  type CampaignMap3dController,
} from './campaign-map-3d';

export interface CampaignScreenActions {
  onSelectArmy(armyId: string): void;
  onMove(targetProvinceId: string): void;
  onMarchRoute(targetProvinceId: string): void;
  onBuyCard(armyId: string, cardId: string): void;
  onRecruitArmy(): void;
  onEndYear(): void;
  onChooseReward(cardId: string): void;
  onProposeTruce(factionId: CampaignPlayableFactionId): void;
  onMenu(): void;
}

export interface CampaignScreenController {
  destroy(): void;
}

export interface CampaignScreenTurnStatus {
  aiTurnActive: boolean;
  activeMovement?: CampaignAiMovement;
  movementHistory: readonly CampaignAiMovement[];
  diplomacyMessage?: string;
}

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

function factionName(factionId: string): string {
  return (
    FACTION_DEFINITIONS.find((faction) => faction.id === factionId)?.name ??
    factionId
  );
}

function renderTerritoryLayer(
  state: CampaignState,
  availableMoves: ReadonlySet<string>,
  selectedProvinceId: string | undefined,
): string {
  const { columns, rows, cellSize, mapWidth, mapHeight, provinceIds } =
    CAMPAIGN_TERRITORY_GRID;
  const ownersByProvince = provinceIds.map((provinceId) =>
    territoryFactionId(state.ownership[provinceId]),
  );
  const fillPaths: Record<CampaignProvinceFactionId, string[]> = {
    poland: [],
    france: [],
    spain: [],
    ottoman: [],
    barbarian: [],
  };
  const borderPaths: Record<CampaignProvinceFactionId, string[]> = {
    poland: [],
    france: [],
    spain: [],
    ottoman: [],
    barbarian: [],
  };
  const highlightPaths = {
    selected: [] as string[],
    friendly: [] as string[],
    enemy: [] as string[],
  };
  const highlightColors = {
    selected: '#ffe678',
    friendly: '#bbf7d0',
    enemy: '#ff4d4d',
  };
  const scaleX = 900 / mapWidth;
  const scaleY = 600 / mapHeight;
  const cellWidth = cellSize * scaleX;
  const cellHeight = cellSize * scaleY;
  const borderWidth = 2.2 * scaleX;

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const cellIndex = row * columns + column;
      const provinceIndex = campaignTerritoryCells[cellIndex];
      if (provinceIndex === undefined || provinceIndex < 0) continue;

      const factionId = ownersByProvince[provinceIndex];
      if (!factionId) {
        throw new RangeError(
          `Unknown territory cell province index: ${provinceIndex}`,
        );
      }
      const provinceId = provinceIds[provinceIndex];
      if (!provinceId) {
        throw new RangeError(
          `Unknown territory cell province index: ${provinceIndex}`,
        );
      }

      const x = column * cellWidth;
      const y = row * cellHeight;
      const cellPath = `M${x.toFixed(2)} ${y.toFixed(2)}h${cellWidth.toFixed(2)}v${cellHeight.toFixed(2)}h-${cellWidth.toFixed(2)}Z`;
      fillPaths[factionId].push(cellPath);
      const highlight = provinceId === selectedProvinceId
        ? 'selected'
        : availableMoves.has(provinceId)
          ? factionId === state.playerFactionId
            ? 'friendly'
            : 'enemy'
          : undefined;
      if (highlight) highlightPaths[highlight].push(cellPath);

      const rightProvinceIndex =
        column + 1 < columns
          ? campaignTerritoryCells[cellIndex + 1]
          : undefined;
      const rightFactionId =
        rightProvinceIndex !== undefined && rightProvinceIndex >= 0
          ? ownersByProvince[rightProvinceIndex]
          : undefined;
      if (rightFactionId && rightFactionId !== factionId) {
        borderPaths[factionId].push(
          `M${(x + cellWidth - 1.2 * scaleX).toFixed(2)} ${y.toFixed(2)}h${borderWidth.toFixed(2)}v${cellHeight.toFixed(2)}h-${borderWidth.toFixed(2)}Z`,
        );
      }

      const lowerProvinceIndex =
        row + 1 < rows
          ? campaignTerritoryCells[cellIndex + columns]
          : undefined;
      const lowerFactionId =
        lowerProvinceIndex !== undefined && lowerProvinceIndex >= 0
          ? ownersByProvince[lowerProvinceIndex]
          : undefined;
      if (lowerFactionId && lowerFactionId !== factionId) {
        borderPaths[factionId].push(
          `M${x.toFixed(2)} ${(y + cellHeight - 1.2 * scaleY).toFixed(2)}h${cellWidth.toFixed(2)}v${(2.2 * scaleY).toFixed(2)}h-${cellWidth.toFixed(2)}Z`,
        );
      }
    }
  }

  const factions = FACTION_DEFINITIONS.map(({ id }) =>
    territoryFactionId(id),
  );
  const fills = factions
    .map(
      (factionId) =>
        fillPaths[factionId].length
          ? `<path class="campaign-territory-fill" data-faction="${factionId}" d="${fillPaths[factionId].join('')}" fill="${campaignTerritoryColors[factionId].fill}" fill-opacity="${factionId === 'barbarian' ? '0.2' : '0.28'}"/>`
          : '',
    )
    .join('');
  const highlights = (
    ['selected', 'friendly', 'enemy'] as const
  )
    .map((kind) =>
      highlightPaths[kind].length
        ? `<path class="campaign-territory-highlight" data-highlight="${kind}" d="${highlightPaths[kind].join('')}" fill="${highlightColors[kind]}" fill-opacity=".34"/>`
        : '',
    )
    .join('');
  const borders = factions
    .map(
      (factionId) =>
        borderPaths[factionId].length
          ? `<path class="campaign-territory-border" data-faction="${factionId}" d="${borderPaths[factionId].join('')}" fill="${campaignTerritoryColors[factionId].border}" fill-opacity=".78"/>`
          : '',
    )
    .join('');

  return `<svg class="campaign-territories" viewBox="0 0 ${mapWidth} ${mapHeight}" preserveAspectRatio="none" aria-hidden="true">${fills}${highlights}${borders}</svg>`;
}

function movementDescription(
  movement: CampaignAiMovement,
  state: CampaignState,
  provinceById: ReadonlyMap<string, (typeof CAMPAIGN_PROVINCES)[number]>,
): string {
  const faction = FACTION_DEFINITIONS.find(
    (candidate) => candidate.id === movement.factionId,
  );
  const army = state.armies[movement.factionId].find(
    (candidate) => candidate.id === movement.armyId,
  );
  const leader = faction?.leaders[army?.leaderIndex ?? 0]?.name.split(' — ')[0];
  const actor = `${factionName(movement.factionId)}${leader ? ` · ${leader}` : ''}`;
  const from = provinceById.get(movement.fromProvinceId)?.name ?? movement.fromProvinceId;
  const to = provinceById.get(movement.toProvinceId)?.name ?? movement.toProvinceId;
  const defender = movement.defenderFactionId
    ? factionName(movement.defenderFactionId)
    : '';

  switch (movement.outcome) {
    case 'rest':
      return `${actor} obozuje w ${to}.`;
    case 'reposition':
      return `${actor} przegrupowuje się: ${from} → ${to}.`;
    case 'patrol':
      return `${actor} patroluje szlak: ${from} → ${to}.`;
    case 'march':
      return `${actor} maszeruje: ${from} → ${to}.`;
    case 'attack':
      return `${actor} atakuje ${to}${defender ? ` (${defender})` : ''}.`;
    case 'conquest':
      return `${actor} zdobywa ${to}${defender ? ` — odebrano: ${defender}` : ''}.`;
    case 'repelled':
      return `${actor} odparta pod ${to}${defender ? `; ${defender} utrzymuje prowincję` : ''}.`;
    case 'draw':
      return `Starcie ${actor} z ${defender || 'obrońcą'} pod ${to} zakończyło się remisem.`;
  }
}

let inspectedProvinceId: string | null = null;

const battleTerrainLabels: Record<string, string> = {
  plain: '🌾 Równina',
  fortress: '🏰 Twierdza',
  port: '⚓ Port',
  river: '🌊 Rzeka',
  forest: '🌲 Las',
};

const UI_PREFS_KEY = 'szabla-campaign-ui';

function uiPrefsClass(): string {
  try {
    const prefs = JSON.parse(
      window.localStorage.getItem(UI_PREFS_KEY) ?? '{}',
    ) as { panel?: boolean; hud?: boolean };
    return `${prefs.panel === false ? ' ui-hide-panel' : ''}${prefs.hud === false ? ' ui-hide-hud' : ''}`;
  } catch {
    return '';
  }
}

export function mountCampaignScreen(
  root: HTMLElement,
  state: CampaignState,
  actions: CampaignScreenActions,
  turnStatus: CampaignScreenTurnStatus = {
    aiTurnActive: false,
    movementHistory: [],
  },
): CampaignScreenController {
  const selectedArmy = state.armies[state.playerFactionId].find(
    (army) => army.id === state.selectedArmyId,
  );
  const availableMoves = new Set(getAvailableCampaignMoves(state));
  const allPlayerArmiesMoved = state.armies[state.playerFactionId].every(
    (army) => army.movedThisTurn,
  );
  const remainingPlayerMoves = state.armies[state.playerFactionId].filter(
    (army) => army.movementPointsLeft > 0,
  ).length;
  const remainingMovementPoints = state.armies[state.playerFactionId].reduce(
    (sum, army) => sum + army.movementPointsLeft,
    0,
  );
  const provinceById = new Map(
    CAMPAIGN_PROVINCES.map((province) => [province.id, province]),
  );
  const mapArtwork = getGraphicUrl('bg_camp_europe');
  const provinceButtons = CAMPAIGN_PROVINCES.map((province) => {
    const siege = state.sieges.find(
      (candidate) => candidate.targetProvinceId === province.id,
    );
    const armies = Object.entries(state.armies).flatMap(
      ([factionId, factionArmies]) =>
        factionArmies
          .filter((army) => army.provinceId === province.id)
          .map((army) => {
            const fid = factionId as CampaignFactionId;
            const art = getOptionalGraphicUrl(campaignUnitArt[fid]);
            const leader =
              FACTION_DEFINITIONS.find((f) => f.id === fid)?.leaders[
                army.leaderIndex
              ]?.name.split(' — ')[0] ?? campaignUnitName[fid];
            return art
              ? `<img class="campaign-army-token" src="${escapeHtml(art)}" alt="" title="${escapeHtml(`${campaignUnitName[fid]} · ${leader} · talia ${army.deckSize}/${army.maxDeckSize}`)}">`
              : `<span class="campaign-army-marker">⚔</span>`;
          }),
    );
    const hasSelectedArmy =
      selectedArmy?.provinceId === province.id;
    const movable = availableMoves.has(province.id);
    const movementTarget =
      turnStatus.activeMovement?.toProvinceId === province.id;
    const moveCost = CAMPAIGN_RELIEF_COST[province.relief];
    const label = `${province.name}, ${factionName(state.ownership[province.id] ?? '')}, teren: ${CAMPAIGN_RELIEF_LABEL[province.relief]} (przejście ${moveCost} pkt)${siege ? `, oblężenie ${siege.turns}. rok` : ''}${movable ? ', możliwy ruch' : ''}`;
    return `<button type="button" class="campaign-province faction-${escapeHtml(state.ownership[province.id] ?? 'none')}${movable ? ' is-reachable' : ''}${armies.length ? ' has-army' : ''}${siege ? ' is-besieged' : ''}${movementTarget ? ' is-movement-target' : ''}${hasSelectedArmy ? ' is-selected-army' : ''}" data-province-id="${escapeHtml(province.id)}" aria-label="${escapeHtml(label)}"${turnStatus.aiTurnActive ? ' disabled' : ''} style="left:${province.x / 9}%;top:${province.y / 6}%"><span class="campaign-province-name">${Object.values({ ...CAMPAIGN_CAPITALS, ...state.capitals }).includes(province.id) ? '👑 ' : ''}${escapeHtml(province.name)}${movable ? ` <b class="campaign-move-cost">${moveCost} pkt</b>` : ''}</span><span class="campaign-armies">${armies.join('')}</span>${siege ? '<span class="campaign-siege-marker">🏰</span>' : ''}</button>`;
  }).join('');
  const territoryLayer = renderTerritoryLayer(
    state,
    availableMoves,
    selectedArmy?.provinceId,
  );
  const territoryLegend = FACTION_DEFINITIONS.map(
    (faction) =>
      `<span><i style="--territory-color:${campaignTerritoryColors[territoryFactionId(faction.id)].fill}"></i>${escapeHtml(faction.name)}</span>`,
  ).join('');
  const movement = turnStatus.activeMovement;
  const movementFrom = movement
    ? provinceById.get(movement.fromProvinceId)
    : undefined;
  const movementTo = movement
    ? provinceById.get(movement.toProvinceId)
    : undefined;
  const movementRouteMarkup =
    movement && movementFrom && movementTo &&
    movement.fromProvinceId !== movement.toProvinceId
      ? `<line class="campaign-movement-route faction-${escapeHtml(movement.factionId)} outcome-${movement.outcome}" data-from="${escapeHtml(movement.fromProvinceId)}" data-to="${escapeHtml(movement.toProvinceId)}" x1="${movementFrom.x}" y1="${movementFrom.y}" x2="${movementTo.x}" y2="${movementTo.y}" marker-end="url(#campaign-movement-arrow)"/>`
      : '';
  const movementTokenMarkup =
    movement && movementFrom && movementTo &&
    movement.fromProvinceId !== movement.toProvinceId
      ? `<span data-march-from="${escapeHtml(movement.fromProvinceId)}" data-march-to="${escapeHtml(movement.toProvinceId)}" data-march-outcome="${movement.outcome}" class="campaign-marching-token faction-${escapeHtml(movement.factionId)}${movement.outcome === 'repelled' || movement.outcome === 'draw' ? ' is-repelled' : ''}" aria-hidden="true" style="--march-from-x:${movementFrom.x / 9}%;--march-from-y:${movementFrom.y / 6}%;--march-to-x:${movementTo.x / 9}%;--march-to-y:${movementTo.y / 6}%"><span>${escapeHtml(FACTION_DEFINITIONS.find((faction) => faction.id === movement.factionId)?.emblem ?? '⚔️')}</span></span>`
      : '';
  const movementStatusMarkup =
    turnStatus.aiTurnActive && movement
      ? `<div class="campaign-turn-status" role="status" aria-live="polite"><strong>⚔️ Tura przeciwników · ${movement.year}</strong><span>${escapeHtml(movementDescription(movement, state, provinceById))}</span></div>`
      : '';
  const movementHistoryMarkup = turnStatus.movementHistory.length
    ? `<details class="campaign-movement-log"${turnStatus.aiTurnActive ? ' open' : ''}><summary>📜 Dziennik ruchów (${turnStatus.movementHistory.length})</summary><ol>${turnStatus.movementHistory
        .map((entry) => `<li class="campaign-movement-entry outcome-${entry.outcome}"><span class="campaign-movement-emblem">${escapeHtml(FACTION_DEFINITIONS.find((faction) => faction.id === entry.factionId)?.emblem ?? '⚔️')}</span><span><strong>${entry.year} · ${escapeHtml(movementDescription(entry, state, provinceById))}</strong></span></li>`)
        .join('')}</ol></details>`
    : '';
  const activeRoute = movementRouteMarkup;
  const connectionLines = CAMPAIGN_EDGES.map(([left, right]) => {
    const from = provinceById.get(left);
    const to = provinceById.get(right);
    if (!from || !to) return '';
    return `<line data-from="${escapeHtml(left)}" data-to="${escapeHtml(right)}" x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}"/>`;
  }).join('');
  const armyButtons = state.armies[state.playerFactionId]
    .map((army) => {
      const province = provinceById.get(army.provinceId);
      const faction = FACTION_DEFINITIONS.find(
        (candidate) => candidate.id === state.playerFactionId,
      );
      const leader = faction?.leaders[army.leaderIndex]?.name.split(' — ')[0];
      const status =
        army.movementPointsLeft <= 0
          ? '<span class="campaign-army-status is-done">✓ ruch wykonany</span>'
          : `<span class="campaign-army-status is-ready">● ${army.movementPointsLeft}/${CAMPAIGN_MOVEMENT_POINTS} pkt ruchu</span>`;
      return `<button type="button" class="campaign-army-choice${army.id === state.selectedArmyId ? ' selected' : ''}" data-army-id="${escapeHtml(army.id)}" data-army-province="${escapeHtml(army.provinceId)}"${army.movementPointsLeft <= 0 || state.isOver || state.pendingReward || turnStatus.aiTurnActive ? ' disabled' : ''}><span class="campaign-army-main"><strong>${escapeHtml(leader ?? 'Armia')}</strong><span>📍 ${escapeHtml(province?.name ?? army.provinceId)} · talia ${army.deckSize}/${army.maxDeckSize}</span></span>${status}</button>`;
    })
    .join('');
  const season = {
    spring: 'Wiosna',
    summer: 'Lato',
    autumn: 'Jesień',
    winter: 'Zima',
  }[state.season];
  const playerOwnsAllProvinces = CAMPAIGN_PROVINCES.every(
    (province) => state.ownership[province.id] === state.playerFactionId,
  );
  const battleReportMarkup = state.lastBattleReport
    ? `<section class="campaign-battle-report" role="status" aria-live="polite"><strong>${state.lastBattleReport.winner === 'draw' ? 'Remis w bitwie' : `Bitwę wygrała: ${escapeHtml(factionName(state.lastBattleReport.winner))}`}</strong>${state.lastBattleReport.losses.length ? `<ul>${state.lastBattleReport.losses.map((loss) => `<li>${escapeHtml(factionName(loss.factionId))}: strata ${loss.cardsLost} kart, talia ${loss.deckSize}${loss.retreatProvinceId ? ` · odwrót do ${escapeHtml(provinceById.get(loss.retreatProvinceId)?.name ?? loss.retreatProvinceId)}` : ''}</li>`).join('')}</ul>` : '<span>Bez strat.</span>'}</section>`
    : '';
  const ownedProvinceCount = CAMPAIGN_PROVINCES.filter(
    (province) => state.ownership[province.id] === state.playerFactionId,
  ).length;
  const factionArtwork = getGraphicUrl(`emblem_${state.playerFactionId}`);
  const factionBoardArtwork = getGraphicUrl(`bg_board_${state.playerFactionId}`);
  const musicEnabled = isMusicEnabled();
  const remainingMoveText = `${remainingMovementPoints} pkt ruchu`;
  const campaignEndMessage = state.isOver
    ? playerOwnsAllProvinces
      ? state.campaignWinner === state.playerFactionId
        ? `👑 ZWYCIĘSTWO w roku ${state.year}! ${factionName(state.playerFactionId)} wygrywa kampanię z ${campaignPoints(state, state.playerFactionId)} PW.`
        : `🏆 Kampanię wygrywa ${state.campaignWinner ? factionName(state.campaignWinner) : 'przeciwnik'} (${state.campaignWinner ? campaignPoints(state, state.campaignWinner) : 0} PW). Twoje PW: ${campaignPoints(state, state.playerFactionId)}.`
      : '💀 Twoja nacja upadła. Kampania przegrana.'
    : '';
  const movementHint = selectedArmy
    ? `Kliknij podświetloną prowincję, aby wykonać ruch wybranej armii, lub zakończ rok, pomijając ${remainingMoveText}.`
    : allPlayerArmiesMoved
      ? 'Wszystkie armie wykonały ruch. Możesz zakończyć rok.'
      : `Wybierz armię na mapie lub zakończ rok, pomijając ${remainingMoveText}.`;
  const totalPlayerArmies = state.armies[state.playerFactionId].length;
  const hudChips = [
    ['📅 Rok', `${state.year} · ${season}`],
    ['🔄 Tura', String(state.turn)],
    [
      '♟️ Punkty ruchu',
      `${remainingMovementPoints}/${totalPlayerArmies * CAMPAIGN_MOVEMENT_POINTS}`,
    ],
    ['🗺️ Prowincje', `${ownedProvinceCount}/${CAMPAIGN_PROVINCES.length}`],
    [
      '⚔️ Armie gotowe',
      `${remainingPlayerMoves} z ${totalPlayerArmies}`,
    ],
    [
      '🏆 Punkty zwycięstwa',
      `${campaignPoints(state, state.playerFactionId)} PW (+${campaignIncome(state, state.playerFactionId)}/rok)`,
    ],
    [
      '⏳ Do końca',
      state.gameLengthYears > 0
        ? `${Math.max(0, state.gameLengthYears - state.turn + 1)} lat`
        : 'bez limitu',
    ],
  ]
    .map(
      ([label, value]) =>
        `<span class="campaign-hud-chip"><small>${label}</small><strong>${escapeHtml(value)}</strong></span>`,
    )
    .join('');
  const hasActiveTruce = FACTION_DEFINITIONS.some(
    (faction) => getCampaignDiplomacy(state, faction.id as never).status === 'truce',
  );
  const nationBoards: Record<string, { name: string; artwork: string }> = {
    poland: { name: 'Dwór Rzeczypospolitej', artwork: 'bg_board_poland' },
    france: { name: 'Wersal — Sala Rady', artwork: 'bg_board_france' },
    spain: { name: 'Escorial i Galeony', artwork: 'bg_board_spain' },
    ottoman: { name: 'Namiot Wezyra', artwork: 'bg_board_ottoman' },
    barbarian: { name: 'Obóz zbójecki', artwork: 'bg_table' },
  };
  const miniCard = (cardId: string, equipped: boolean): string => {
    const card = CARD_DEFINITIONS.find(
      (candidate) => candidate.id === cardId,
    );
    if (!card) return '';
    const art = getOptionalGraphicUrl(card.id);
    return `<button type="button" class="campaign-mini-card${equipped ? ' is-equipped' : ''}" data-card-zoom="${escapeHtml(card.id)}" title="${escapeHtml(CARD_NOTES[card.id] ?? card.name)}">${art ? `<img src="${escapeHtml(art)}" alt="" loading="lazy">` : `<span class="campaign-mini-card-art">${escapeHtml(card.effectIcon ?? '🃏')}</span>`}<b class="campaign-mini-card-str">${card.str}</b><small>${escapeHtml(card.name)}</small></button>`;
  };
  const nationCards = FACTION_DEFINITIONS.map((faction) => {
    const factionId = faction.id as CampaignPlayableFactionId | 'barbarian';
    const isPlayer = factionId === state.playerFactionId;
    const diplomacy = getCampaignDiplomacy(state, factionId);
    const provinces = CAMPAIGN_PROVINCES.filter(
      (province) => state.ownership[province.id] === factionId,
    ).length;
    const armies = state.armies[factionId];
    const deckTotal = armies.reduce((sum, army) => sum + army.deckSize, 0);
    const leaders = armies
      .map(
        (army) =>
          faction.leaders[army.leaderIndex]?.name.split(' — ')[0] ??
          'Dowódca',
      )
      .filter((name, index, all) => all.indexOf(name) === index);
    const board = nationBoards[factionId] ?? nationBoards.barbarian;
    const boardArt = board ? getOptionalGraphicUrl(board.artwork) : undefined;
    const emblemArt = getOptionalGraphicUrl(`emblem_${factionId}`);
    const statusMarkup = isPlayer
      ? '<span class="campaign-diplomacy-status is-player">👑 Twoja nacja</span>'
      : diplomacy.status === 'truce'
        ? `<span class="campaign-diplomacy-status is-truce">🕊️ Rozejm · jeszcze ${diplomacy.yearsRemaining} ${diplomacy.yearsRemaining === 1 ? 'rok' : 'lata'}</span>`
        : '<span class="campaign-diplomacy-status is-war">⚔️ Wojna</span>';
    const proposeButton =
      !isPlayer &&
      factionId !== 'barbarian' &&
      diplomacy.status === 'war' &&
      provinces > 0 &&
      !state.isOver &&
      !turnStatus.aiTurnActive
        ? `<button type="button" class="campaign-truce-btn" data-truce-faction="${escapeHtml(factionId)}"${hasActiveTruce ? ' disabled title="Obowiązuje już inny rozejm"' : ''}>🕊️ Rozejm ${CAMPAIGN_TRUCE_YEARS} lata</button>`
        : !isPlayer && factionId === 'barbarian'
          ? '<span class="campaign-diplomacy-note">bez negocjacji</span>'
          : '';
    // Wyposażenie: gracz pokazuje odblokowane karty historyczne,
    // pozostałe nacje swoje karty historyczne z puli nacji.
    const equippedIds = isPlayer
      ? [
          ...state.historicalUnlocks.faction,
          ...state.historicalUnlocks.neutral,
        ]
      : CARD_DEFINITIONS.filter(
          (card) => card.poolGroup === factionId && card.source === 'historical',
        )
          .slice(0, 6)
          .map((card) => card.id);
    const cardsMarkup = equippedIds.length
      ? `<div class="campaign-nation-cards" aria-label="Karty nacji ${escapeHtml(faction.name)}">${equippedIds.map((cardId) => miniCard(cardId, isPlayer)).join('')}</div>`
      : '<p class="campaign-nation-nocards">Brak kart historycznych — walczy talią zbójecką.</p>';
    return `<article class="campaign-nation-card faction-${escapeHtml(factionId)}${isPlayer ? ' is-player' : ''}" style="--nation-board: url('${escapeHtml(boardArt ?? '')}'); --territory-color:${campaignTerritoryColors[territoryFactionId(factionId)].fill}">
      <header>
        ${emblemArt ? `<img class="campaign-nation-emblem" src="${escapeHtml(emblemArt)}" alt="">` : `<span class="campaign-nation-emblem">${escapeHtml(faction.emblem)}</span>`}
        <span class="campaign-nation-title"><strong>${escapeHtml(faction.name)}</strong><small>🪑 ${escapeHtml(board?.name ?? 'Stół nacji')}</small></span>
        ${statusMarkup}
      </header>
      <p class="campaign-nation-stats">🗺️ ${provinces} prowincji · ⚔️ ${armies.length} ${armies.length === 1 ? 'armia' : 'armie'} · 🃏 talie ${deckTotal} kart</p>
      <p class="campaign-nation-leaders">👑 ${escapeHtml(leaders.join(' · ') || 'brak dowódców')}</p>
      <p class="campaign-nation-ability" title="${escapeHtml(faction.perk)}">${escapeHtml(faction.nativeAbility.icon)} <strong>${escapeHtml(faction.nativeAbility.name)}</strong> — ${escapeHtml(faction.nativeAbility.shortTag)}</p>
      <p class="campaign-nation-cards-label">${isPlayer ? '🎒 Wyposażone karty historyczne' : '🃏 Karty historyczne nacji'}</p>
      ${cardsMarkup}
      ${proposeButton ? `<footer>${proposeButton}</footer>` : ''}
    </article>`;
  }).join('');
  const playerPoints = campaignPoints(state, state.playerFactionId);
  const economyMarkup = `<section class="campaign-economy" aria-label="Ekonomia i ranking">
    <h2>🏆 Punkty zwycięstwa: ${playerPoints} PW <small>(+${campaignIncome(state, state.playerFactionId)}/rok)</small></h2>
    <ol class="campaign-standings">${campaignStandings(state)
      .map(
        (row, index) =>
          `<li class="${row.factionId === state.playerFactionId ? 'is-player' : ''}"><span>${index + 1}. ${escapeHtml(factionName(row.factionId))}</span><b>${row.points} PW</b><small>${row.provinces} prow. · +${row.income}/rok</small></li>`,
      )
      .join('')}</ol>
    <div class="campaign-economy-actions">
      <button type="button" class="campaign-economy-btn" data-recruit-army${playerPoints < CAMPAIGN_ECONOMY.newArmyCost || state.armies[state.playerFactionId].length >= CAMPAIGN_ECONOMY.maxArmies || state.isOver ? ' disabled' : ''}>♟️ Nowa armia (${CAMPAIGN_ECONOMY.newArmyCost} PW)</button>
    </div>
    <small>👑 Twoja stolica +${CAMPAIGN_ECONOMY.capitalIncomeByFaction[state.playerFactionId]} PW/rok (dochód stolic zależy od położenia nacji), prowincja +${CAMPAIGN_ECONOMY.provinceIncome}, premia imperium +1 za każde ${CAMPAIGN_ECONOMY.empireBonusPer} prowincji. Bitwa: wygrana +${CAMPAIGN_ECONOMY.conquestPoints}, obrona +${CAMPAIGN_ECONOMY.defensePoints}, porażka ${CAMPAIGN_ECONOMY.defeatPoints}, stolica wroga +${CAMPAIGN_ECONOMY.capitalCapturePoints}. Wydane PW obniżają wynik końcowy.</small>
  </section>`;
  const shopMarkup = selectedArmy
    ? `<section class="campaign-shop" aria-label="Sklep kart talii">
        <h2>🃏 Budowanie talii — ${escapeHtml(campaignUnitName[state.playerFactionId])} (${selectedArmy.deckSize}/${selectedArmy.maxDeckSize} kart)</h2>
        <div class="campaign-shop-list">${campaignCardShop(state, state.playerFactionId, selectedArmy.id)
          .map((offer) => {
            const art = getOptionalGraphicUrl(offer.cardId);
            const soldOut = offer.owned >= offer.stock;
            const disabled =
              soldOut ||
              playerPoints < offer.cost ||
              selectedArmy.maxDeckSize >= CAMPAIGN_ECONOMY.maxDeckSize ||
              state.isOver;
            return `<div class="campaign-shop-card">
              <button type="button" class="campaign-shop-zoom" data-card-zoom="${escapeHtml(offer.cardId)}" title="Przybliż kartę">
                ${art ? `<img src="${escapeHtml(art)}" alt="" loading="lazy">` : ''}
                <span class="campaign-shop-name">${escapeHtml(offer.name)}</span>
              </button>
              <span class="campaign-shop-note">${escapeHtml(CARD_NOTES[offer.cardId] ?? '')}</span>
              <span class="campaign-shop-meta">⚔️ ${offer.str} · masz ${offer.owned}/${offer.stock}</span>
              <button type="button" class="campaign-shop-buy" data-buy-card="${escapeHtml(offer.cardId)}" data-army-id="${escapeHtml(selectedArmy.id)}"${disabled ? ' disabled' : ''}>${soldOut ? 'limit' : `Kup · ${offer.cost} PW`}</button>
            </div>`;
          })
          .join('')}</div>
        <small>Cena rośnie z siłą karty; medyk i szpieg drożsi, karty więzi +1 PW. Silne karty mają mniejszy limit sztuk. Kupiona karta zawsze wchodzi do talii bitewnej tej armii.</small>
      </section>`
    : '';
  const routesMarkup = selectedArmy
    ? `<section class="campaign-move-routes" aria-label="Możliwe ruchy wybranej talii">
        <h2>🧭 Możliwe ruchy — ${escapeHtml(campaignUnitName[state.playerFactionId])} (${selectedArmy.movementPointsLeft}/${CAMPAIGN_MOVEMENT_POINTS} pkt)</h2>
        <div class="campaign-move-routes-list">${campaignRoutes(state, selectedArmy.id)
          .map((route) => {
            const target = provinceById.get(route.targetProvinceId);
            const owner = state.ownership[route.targetProvinceId] ?? 'barbarian';
            const truceBlocked =
              route.endsInBattle && getCampaignDiplomacy(state, owner).status === 'truce';
            const routeNames = route.path
              .map((id) => provinceById.get(id)?.name ?? id)
              .join(' → ');
            return `<button type="button" class="campaign-route" data-route-target="${escapeHtml(route.targetProvinceId)}"${turnStatus.aiTurnActive || state.isOver || state.pendingReward || selectedArmy.movementPointsLeft <= 0 || truceBlocked ? ' disabled' : ''} title="Trasa: ${escapeHtml(routeNames)}">
              <strong>${route.endsInBattle ? '⚔️ ' : ''}${escapeHtml(target?.name ?? route.targetProvinceId)}</strong>
              <span class="campaign-route-cost${route.reachableThisYear ? '' : ' is-far'}">${route.totalCost} pkt · ${route.years} ${route.years === 1 ? 'rok' : 'lata'}</span>
              <small>${escapeHtml(factionName(owner))}${truceBlocked ? ' · 🕊️ rozejm' : ''} · przez: ${escapeHtml(routeNames)}</small>
            </button>`;
          })
          .join('')}</div>
        <small>Kliknij cel, aby maszerować trasą w tym roku (do wyczerpania punktów albo bitwy).</small>
      </section>`
    : '';
  const inspected =
    provinceById.get(inspectedProvinceId ?? '') ??
    provinceById.get(selectedArmy?.provinceId ?? '') ??
    CAMPAIGN_PROVINCES.find(
      (province) => state.ownership[province.id] === state.playerFactionId,
    );
  const inspectedOwner = inspected
    ? (state.ownership[inspected.id] ?? 'barbarian')
    : 'barbarian';
  const inspectedArmies = inspected
    ? FACTION_DEFINITIONS.flatMap((faction) =>
        state.armies[faction.id as CampaignFactionId]
          .filter((army) => army.provinceId === inspected.id)
          .map((army) => ({
            faction,
            army,
            leader:
              faction.leaders[army.leaderIndex]?.name.split(' — ')[0] ??
              'Dowódca',
          })),
      )
    : [];
  const inspectedNeighbors = inspected
    ? CAMPAIGN_EDGES.flatMap(([left, right]) =>
        left === inspected.id
          ? [right]
          : right === inspected.id
            ? [left]
            : [],
      )
        .map((id) => provinceById.get(id)?.name ?? id)
        .sort()
    : [];
  const inspectedSiege = inspected
    ? state.sieges.find((siege) => siege.targetProvinceId === inspected.id)
    : undefined;
  const provinceDetailMarkup = inspected
    ? `<section class="campaign-province-detail" aria-label="Szczegóły prowincji ${escapeHtml(inspected.name)}">
        <h2>📍 ${escapeHtml(inspected.name)}</h2>
        <p><span class="campaign-legend-swatch faction-${escapeHtml(inspectedOwner)}"></span> ${escapeHtml(factionName(inspectedOwner))}${inspectedOwner === state.playerFactionId ? ' (Twoja)' : ''}</p>
        <p>${escapeHtml(battleTerrainLabels[inspected.terrain] ?? inspected.terrain)} · ukształtowanie: ${escapeHtml(CAMPAIGN_RELIEF_LABEL[inspected.relief])} · przejście ${CAMPAIGN_RELIEF_COST[inspected.relief]} pkt</p>
        ${
          inspectedArmies.length
            ? inspectedArmies
                .map(
                  ({ faction, army, leader }) =>
                    `<p>⚔️ ${escapeHtml(faction.name)} · ${escapeHtml(leader)} · talia ${army.deckSize}/${army.maxDeckSize}</p>`,
                )
                .join('')
            : `<p>🛡️ Garnizon: talia ${state.garrisonDeck[inspected.id] ?? 14}</p>`
        }
        ${inspectedSiege ? `<p>🏰 Oblężenie: rok ${inspectedSiege.turns} (${escapeHtml(factionName(inspectedSiege.attackerFactionId))})</p>` : ''}
        ${state.regionalEffects
          .filter((effect) => effect.provinceIds.includes(inspected.id))
          .map(
            (effect) =>
              `<p>${effect.kind === 'plague' ? '☠️' : '✨'} ${escapeHtml(effect.name)} — karty ${effect.powerDelta > 0 ? '+' : ''}${effect.powerDelta} siły do ${effect.untilYear} r.</p>`,
          )
          .join('')}
        <p class="campaign-province-neighbors">Sąsiedzi: ${escapeHtml(inspectedNeighbors.join(', '))}</p>
        <small>Kliknij inną prowincję na mapie, aby zobaczyć jej szczegóły.</small>
      </section>`
    : '';
  const eventLogMarkup = `<section class="campaign-event-log" aria-label="Dziennik wydarzeń"><h2>📜 Dziennik wydarzeń</h2>${
    state.eventLog.length
      ? `<ol>${[...state.eventLog]
          .slice(-10)
          .reverse()
          .map(
            (entry) =>
              `<li><b>${entry.year}</b> ${escapeHtml(entry.text)}</li>`,
          )
          .join('')}</ol>`
      : '<p>Brak wpisów.</p>'
  }</section>`;
  const diplomacyMarkup = `<section class="campaign-diplomacy" aria-label="Stoły nacji i stosunki z frakcjami"><h2>Stoły nacji</h2><div class="campaign-nation-list">${nationCards}</div>${turnStatus.diplomacyMessage ? `<p class="campaign-diplomacy-message" role="status" aria-live="polite">${escapeHtml(turnStatus.diplomacyMessage)}</p>` : ''}<p class="campaign-diplomacy-hint">Rozejm trwa ${CAMPAIGN_TRUCE_YEARS} lata i wstrzymuje ataki obu stron. Naraz obowiązuje jeden; frakcja odrzuci go, gdy jest wyraźnie silniejsza.</p></section>`;
  const rotateMarkup = `<div class="campaign-rotate" role="dialog" aria-label="Obróć telefon"><div class="campaign-rotate-phone" aria-hidden="true"><span></span></div><strong>Obróć telefon poziomo</strong><p>Kampania jest zaprojektowana w poziomie — mapa i HUD będą wtedy czytelniejsze.</p><button type="button" class="menu-btn" data-action="campaign-portrait-ok">Gram w pionie</button></div>`;
  const rewardMarkup = state.pendingReward
    ? (() => {
        const cards = state.pendingReward.cardIds.map((cardId) => {
          const card = CARD_DEFINITIONS.find(
            (candidate) =>
              candidate.id === cardId && candidate.source === 'historical',
          );
          if (!card) throw new RangeError(`Unknown campaign reward: ${cardId}`);
          return `<button type="button" class="campaign-reward-card" data-reward-card="${escapeHtml(card.id)}"><strong>${escapeHtml(card.name)}</strong><span>${escapeHtml(card.armTag ?? '')}</span><p>${escapeHtml(card.desc ?? '')}</p></button>`;
        });
        return `<div class="campaign-reward-backdrop"><section class="campaign-panel campaign-reward-dialog" role="dialog" aria-modal="true" aria-labelledby="campaignRewardTitle"><h2 id="campaignRewardTitle">🏆 Podbój ${escapeHtml(provinceById.get(state.pendingReward.provinceId)?.name ?? state.pendingReward.provinceId)} — wybierz kartę historyczną</h2><p>Ta karta zostanie na stałe odblokowana w tej kampanii.</p><div class="campaign-reward-list">${cards.join('')}</div></section></div>`;
      })()
    : '';

  root.innerHTML = `
    <section class="campaign-screen campaign-active${uiPrefsClass()} camp-theme-${escapeHtml(state.playerFactionId)}" style="--campaign-map-art: url('${escapeHtml(mapArtwork)}'); --campaign-board-art: url('${escapeHtml(factionBoardArtwork)}')">
      <header class="campaign-header">
        <div class="campaign-identity">
          <img src="${escapeHtml(factionArtwork)}" alt="">
          <div><p class="campaign-eyebrow">Wyprawa wojenna</p><h1>${escapeHtml(factionName(state.playerFactionId))}</h1><p>A.D. ${state.year} · ${season}</p></div>
        </div>
        <div class="campaign-hud" aria-label="Stan kampanii">${hudChips}</div>
        <div class="campaign-header-actions">
          <button type="button" class="music-toggle" data-action="music-toggle" aria-label="${musicEnabled ? 'Wycisz muzykę' : 'Włącz muzykę'}" aria-pressed="${musicEnabled}" title="${musicEnabled ? 'Wycisz muzykę' : 'Włącz muzykę'}">${musicEnabled ? '♫' : '🔇'}</button>
          <button type="button" class="menu-btn" data-action="campaign-menu"${turnStatus.aiTurnActive ? ' disabled' : ''}>Menu</button>
        </div>
      </header>
      <p class="music-status" role="status" aria-live="polite"></p>
      <div class="campaign-layout">
        <div class="campaign-map-wrap">
          <span class="campaign-map-stamp">EUROPA · ${state.year}</span>
          <div class="campaign-map-controls" role="group" aria-label="Sterowanie mapą">
            <button type="button" data-map-action="toggle-3d" aria-pressed="true" title="Przełącz mapę 3D / 2D">3D</button>
            <button type="button" data-map-action="zoom-in" aria-label="Przybliż mapę" title="Przybliż mapę">+</button>
            <button type="button" data-map-action="zoom-out" aria-label="Oddal mapę" title="Oddal mapę">−</button>
            <button type="button" data-map-action="reset-camera" aria-label="Resetuj widok mapy" title="Resetuj widok mapy">⌂</button>
            <button type="button" data-ui-toggle="panel" aria-label="Pokaż lub ukryj panel" title="Panel boczny">▤</button>
            <button type="button" data-ui-toggle="hud" aria-label="Pokaż lub ukryj pasek HUD" title="Pasek HUD">☰</button>
            <button type="button" data-ui-toggle="fullscreen" aria-label="Mapa na cały ekran" title="Mapa na cały ekran">⛶</button>
          </div>
          <button type="button" class="menu-btn primary campaign-end-year-float" data-action="campaign-end-year"${!state.isOver && !state.pendingReward && !turnStatus.aiTurnActive ? '' : ' disabled'}>Koniec roku</button>
          <div class="campaign-map" role="group" aria-label="Trójwymiarowa mapa kampanii Europy">
            ${territoryLayer}
            <svg class="campaign-routes" viewBox="0 0 900 600" aria-hidden="true"><defs><marker id="campaign-movement-arrow" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 z"/></marker></defs>${connectionLines}${activeRoute}</svg>
            ${provinceButtons}
            ${movementTokenMarkup}
          </div>
          <p class="campaign-map-hint">Przeciągnij, aby przesunąć mapę · szczypanie, kółko lub podwójne stuknięcie przybliża · Shift+przeciąganie obraca stół · ⌂ resetuje widok</p>
          ${movementStatusMarkup}
        </div>
        <aside class="campaign-panel">
          <div class="campaign-dominion">
            <div><span>Władza nad prowincjami</span><strong>${ownedProvinceCount}/${CAMPAIGN_PROVINCES.length}</strong></div>
            <div class="campaign-dominion-track" role="progressbar" aria-label="Udział kontrolowanych prowincji" aria-valuemin="0" aria-valuemax="${CAMPAIGN_PROVINCES.length}" aria-valuenow="${ownedProvinceCount}"><span style="width:${(ownedProvinceCount / CAMPAIGN_PROVINCES.length) * 100}%"></span></div>
          </div>
          <h2>Twoje armie</h2>
          <div class="campaign-armies-list">${armyButtons || '<p>Brak armii.</p>'}</div>
          <p class="campaign-movement-hint" aria-live="polite">${escapeHtml(movementHint)}</p>
          ${provinceDetailMarkup}
          ${state.regionalEffects.length ? `<section class="campaign-regional-events" aria-label="Plagi i cuda regionalne"><h2>☠️✨ Plagi i cuda regionu</h2>${state.regionalEffects.map((effect) => `<p>${effect.kind === 'plague' ? '☠️' : '✨'} <b>${escapeHtml(effect.name)}</b> (${effect.provinceIds.map((id) => escapeHtml(CAMPAIGN_PROVINCES.find((province) => province.id === id)?.name ?? id)).join(', ')}) — karty ${effect.powerDelta > 0 ? '+' : ''}${effect.powerDelta} siły do ${effect.untilYear} r.</p>`).join('')}</section>` : ''}
          ${economyMarkup}
          ${shopMarkup}
          ${routesMarkup}
          ${diplomacyMarkup}
          <div class="campaign-territory-legend" aria-label="Legenda wpływów"><strong>Wpływy</strong>${territoryLegend}</div>
          <div class="campaign-terrain-legend" aria-label="Legenda terenu i czasu przejścia"><strong>Teren · czas przejścia</strong><span>Góry (szczyty na mapie) — 3 pkt</span><span>Wzgórza (łuki) — 2 pkt</span><span>Las (sosny) — 2 pkt</span><span>Nizina — 1 pkt</span><small>Armia ma ${CAMPAIGN_MOVEMENT_POINTS} pkt ruchu na rok; bitwa kończy marsz.</small></div>
          ${battleReportMarkup}
          ${movementHistoryMarkup}
          ${campaignEndMessage ? `<p class="campaign-finished" role="status">${escapeHtml(campaignEndMessage)}</p>` : ''}
          ${eventLogMarkup}
          <button type="button" class="menu-btn primary" data-action="campaign-end-year"${!state.isOver && !state.pendingReward && !turnStatus.aiTurnActive ? '' : ' disabled'}>Koniec roku</button>
        </aside>
      </div>
      ${rewardMarkup}
      ${rotateMarkup}
    </section>`;

  try {
    if (window.sessionStorage.getItem('szabla.campaign-portrait-ok') === '1') {
      root.querySelector('.campaign-rotate')?.classList.add('is-dismissed');
    }
  } catch {
    // Brak sessionStorage nie blokuje gry.
  }
  const mapElement = root.querySelector<HTMLElement>('.campaign-map');
  let map3d: CampaignMap3dController | null = null;
  if (mapElement) {
    map3d = mountCampaignMap3d(mapElement, {
      mapArtwork,
      ownership: state.ownership,
      availableMoves,
      selectedProvinceId: selectedArmy?.provinceId,
      playerFactionId: state.playerFactionId,
    });
    let prefer3d: boolean;
    try {
      prefer3d = window.localStorage.getItem('szabla.campaign-map-mode') !== '2d';
    } catch {
      prefer3d = true;
    }
    const enabled = map3d?.setEnabled(prefer3d) ?? false;
    const toggle = root.querySelector<HTMLButtonElement>(
      '[data-map-action="toggle-3d"]',
    );
    if (toggle) {
      toggle.textContent = enabled ? '3D' : '2D';
      toggle.setAttribute('aria-pressed', String(enabled));
      toggle.disabled = !map3d;
      if (!map3d) toggle.title = 'Mapa 3D jest niedostępna w tej przeglądarce';
    }
    root
      .querySelector('.campaign-map-hint')
      ?.toggleAttribute('hidden', !enabled);
  }

  const showCardZoom = (cardId: string): void => {
    const card = CARD_DEFINITIONS.find(
      (candidate) => candidate.id === cardId,
    );
    if (!card) return;
    root.querySelector('.campaign-card-zoom')?.remove();
    const art = getOptionalGraphicUrl(card.id);
    const overlay = document.createElement('div');
    overlay.className = 'campaign-card-zoom';
    overlay.innerHTML = `<div class="campaign-card-zoom-card" role="dialog" aria-label="${escapeHtml(card.name)}">
      ${art ? `<img src="${escapeHtml(art)}" alt="${escapeHtml(card.name)}">` : ''}
      <div class="campaign-card-zoom-body">
        <h3>${escapeHtml(card.name)} <span>⚔️ ${card.str}</span></h3>
        ${card.armTag ? `<small>${escapeHtml(card.armTag)}</small>` : ''}
        <p class="campaign-card-note">📜 ${escapeHtml(CARD_NOTES[card.id] ?? '')}</p>
        ${card.desc ? `<p>${escapeHtml(card.desc)}</p>` : ''}
        <button type="button" class="campaign-economy-btn" data-zoom-close>Zamknij</button>
      </div>
    </div>`;
    overlay.addEventListener('click', (zoomEvent) => {
      if (
        zoomEvent.target === overlay ||
        (zoomEvent.target as Element).closest('[data-zoom-close]')
      ) {
        overlay.remove();
      }
    });
    root.append(overlay);
  };

  const handleClick = (event: MouseEvent): void => {
    if (!(event.target instanceof Element)) return;
    const mapAction = event.target.closest<HTMLButtonElement>(
      '[data-map-action]',
    );
    if (mapAction?.dataset.mapAction) {
      if (mapAction.dataset.mapAction === 'toggle-3d' && map3d) {
        const enabled = map3d.setEnabled(!map3d.isEnabled());
        mapAction.textContent = enabled ? '3D' : '2D';
        mapAction.setAttribute('aria-pressed', String(enabled));
        root
          .querySelector('.campaign-map-hint')
          ?.toggleAttribute('hidden', !enabled);
        try {
          window.localStorage.setItem(
            'szabla.campaign-map-mode',
            enabled ? '3d' : '2d',
          );
        } catch {
          // Preferencja widoku jest opcjonalna.
        }
      } else if (mapAction.dataset.mapAction === 'zoom-in') {
        map3d?.zoomBy(0.68);
      } else if (mapAction.dataset.mapAction === 'zoom-out') {
        map3d?.zoomBy(1.45);
      } else if (mapAction.dataset.mapAction === 'reset-camera') {
        map3d?.resetCamera();
      }
      return;
    }
    const rewardButton =
      event.target.closest<HTMLButtonElement>('[data-reward-card]');
    if (rewardButton?.dataset.rewardCard) {
      actions.onChooseReward(rewardButton.dataset.rewardCard);
      return;
    }
    const truceButton =
      event.target.closest<HTMLButtonElement>('[data-truce-faction]');
    if (truceButton?.dataset.truceFaction) {
      actions.onProposeTruce(
        truceButton.dataset.truceFaction as CampaignPlayableFactionId,
      );
      return;
    }
    if (event.target.closest('[data-action="campaign-portrait-ok"]')) {
      try {
        window.sessionStorage.setItem('szabla.campaign-portrait-ok', '1');
      } catch {
        // Brak sessionStorage nie blokuje gry.
      }
      root
        .querySelector('.campaign-rotate')
        ?.classList.add('is-dismissed');
      return;
    }
    const recruitButton =
      event.target.closest<HTMLButtonElement>('[data-recruit-army]');
    if (recruitButton && !recruitButton.disabled) {
      actions.onRecruitArmy();
      return;
    }
    const uiToggle =
      event.target.closest<HTMLButtonElement>('[data-ui-toggle]');
    if (uiToggle?.dataset.uiToggle) {
      const screen = root.querySelector('.campaign-active');
      if (screen) {
        if (uiToggle.dataset.uiToggle === 'panel') {
          screen.classList.toggle('ui-hide-panel');
        } else if (uiToggle.dataset.uiToggle === 'hud') {
          screen.classList.toggle('ui-hide-hud');
        } else {
          const hide = !(
            screen.classList.contains('ui-hide-panel') &&
            screen.classList.contains('ui-hide-hud')
          );
          screen.classList.toggle('ui-hide-panel', hide);
          screen.classList.toggle('ui-hide-hud', hide);
          if (hide) {
            void document.documentElement
              .requestFullscreen?.()
              .catch(() => undefined);
          } else if (document.fullscreenElement) {
            void document.exitFullscreen().catch(() => undefined);
          }
        }
        try {
          window.localStorage.setItem(
            UI_PREFS_KEY,
            JSON.stringify({
              panel: !screen.classList.contains('ui-hide-panel'),
              hud: !screen.classList.contains('ui-hide-hud'),
            }),
          );
        } catch {
          // Preferencje układu są opcjonalne.
        }
      }
      return;
    }
    const zoomButton =
      event.target.closest<HTMLButtonElement>('[data-card-zoom]');
    if (zoomButton?.dataset.cardZoom) {
      showCardZoom(zoomButton.dataset.cardZoom);
      return;
    }
    const buyButton =
      event.target.closest<HTMLButtonElement>('[data-buy-card]');
    if (
      buyButton?.dataset.buyCard &&
      buyButton.dataset.armyId &&
      !buyButton.disabled
    ) {
      actions.onBuyCard(buyButton.dataset.armyId, buyButton.dataset.buyCard);
      return;
    }
    const routeButton =
      event.target.closest<HTMLButtonElement>('[data-route-target]');
    if (routeButton?.dataset.routeTarget && !routeButton.disabled) {
      actions.onMarchRoute(routeButton.dataset.routeTarget);
      return;
    }
    const armyButton = event.target.closest<HTMLButtonElement>('[data-army-id]');
    if (armyButton?.dataset.armyId) {
      if (armyButton.dataset.armyProvince) {
        map3d?.focusProvince(armyButton.dataset.armyProvince);
      }
      actions.onSelectArmy(armyButton.dataset.armyId);
      return;
    }
    const provinceButton =
      event.target.closest<HTMLButtonElement>('[data-province-id]');
    if (provinceButton?.dataset.provinceId) {
      if (availableMoves.has(provinceButton.dataset.provinceId)) {
        actions.onMove(provinceButton.dataset.provinceId);
      } else {
        inspectedProvinceId = provinceButton.dataset.provinceId;
        const ownArmy = state.armies[state.playerFactionId].find(
          (army) =>
            army.provinceId === provinceButton.dataset.provinceId &&
            army.movementPointsLeft > 0,
        );
        if (ownArmy && ownArmy.id !== state.selectedArmyId) {
          actions.onSelectArmy(ownArmy.id);
          return;
        }
        // Ponowny wybór tej samej armii odświeża panel ze szczegółami.
        if (state.selectedArmyId) {
          actions.onSelectArmy(state.selectedArmyId);
        } else if (state.armies[state.playerFactionId][0]) {
          actions.onSelectArmy(state.armies[state.playerFactionId][0].id);
        }
      }
      return;
    }
    if (event.target.closest('[data-action="campaign-end-year"]')) {
      actions.onEndYear();
      return;
    }
    if (event.target.closest('[data-action="campaign-menu"]')) {
      actions.onMenu();
    }
  };
  root.addEventListener('click', handleClick);
  return {
    destroy: () => {
      map3d?.destroy();
      root.removeEventListener('click', handleClick);
    },
  };
}
