import {
  CAMPAIGN_EDGES,
  CAMPAIGN_PROVINCES,
  type CampaignProvinceFactionId,
} from '../content/campaign';
import { CAMPAIGN_TERRITORY_GRID } from '../content/campaign-territory-grid';
import { CARD_DEFINITIONS } from '../content/cards';
import { FACTION_DEFINITIONS } from '../content/factions';
import {
  getAvailableCampaignMoves,
  type CampaignState,
} from '../game/campaign';
import type { CampaignAiMovement } from '../ai/campaign-ai';
import { isMusicEnabled } from '../audio/music';
import { getGraphicUrl } from './artwork';

export interface CampaignScreenActions {
  onSelectArmy(armyId: string): void;
  onMove(targetProvinceId: string): void;
  onEndYear(): void;
  onChooseReward(cardId: string): void;
  onMenu(): void;
}

export interface CampaignScreenController {
  destroy(): void;
}

export interface CampaignScreenTurnStatus {
  aiTurnActive: boolean;
  activeMovement?: CampaignAiMovement;
  movementHistory: readonly CampaignAiMovement[];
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

const territoryColors: Record<
  CampaignProvinceFactionId,
  { fill: string; border: string }
> = {
  poland: { fill: '#c8372d', border: '#ff7d70' },
  france: { fill: '#2f6fd6', border: '#7ab4ff' },
  spain: { fill: '#d9a426', border: '#ffe07a' },
  ottoman: { fill: '#248f52', border: '#6ee7a0' },
  barbarian: { fill: '#8c5a36', border: '#e5b084' },
};

function isCampaignProvinceFactionId(
  factionId: string | undefined,
): factionId is CampaignProvinceFactionId {
  return factionId !== undefined && Object.hasOwn(territoryColors, factionId);
}

function territoryFactionId(
  factionId: string | undefined,
): CampaignProvinceFactionId {
  if (!isCampaignProvinceFactionId(factionId)) {
    throw new RangeError(`Unknown campaign territory owner: ${String(factionId)}`);
  }
  return factionId;
}

function decodeCampaignTerritoryGrid(): Int8Array {
  const { columns, rows, provinceIds, runs } = CAMPAIGN_TERRITORY_GRID;
  const cellCount = columns * rows;
  const cells = new Int8Array(cellCount);
  let cursor = 0;

  if (
    provinceIds.length !== CAMPAIGN_PROVINCES.length ||
    provinceIds.some(
      (provinceId, index) =>
        provinceId !== CAMPAIGN_PROVINCES[index]?.id,
    )
  ) {
    throw new Error('Campaign territory raster does not match province order.');
  }

  for (const encodedRun of runs.split(',')) {
    const separator = encodedRun.indexOf(':');
    if (separator < 0) {
      throw new SyntaxError(`Invalid campaign territory run: ${encodedRun}`);
    }

    const provinceIndex = Number(encodedRun.slice(0, separator));
    const runLength = Number(encodedRun.slice(separator + 1));
    if (
      !Number.isInteger(provinceIndex) ||
      provinceIndex < -1 ||
      provinceIndex >= provinceIds.length ||
      !Number.isInteger(runLength) ||
      runLength < 1 ||
      cursor + runLength > cellCount
    ) {
      throw new RangeError(`Invalid campaign territory run: ${encodedRun}`);
    }

    cells.fill(provinceIndex, cursor, cursor + runLength);
    cursor += runLength;
  }

  if (cursor !== cellCount) {
    throw new RangeError(
      `Campaign territory raster has ${cursor} cells; expected ${cellCount}.`,
    );
  }
  return cells;
}

const campaignTerritoryCells = decodeCampaignTerritoryGrid();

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
          ? `<path class="campaign-territory-fill" data-faction="${factionId}" d="${fillPaths[factionId].join('')}" fill="${territoryColors[factionId].fill}" fill-opacity="${factionId === 'barbarian' ? '0.2' : '0.28'}"/>`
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
          ? `<path class="campaign-territory-border" data-faction="${factionId}" d="${borderPaths[factionId].join('')}" fill="${territoryColors[factionId].border}" fill-opacity=".78"/>`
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
    (army) => !army.movedThisTurn,
  ).length;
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
          .map(
            () =>
              `<span class="campaign-army-marker">${escapeHtml(factionId === state.playerFactionId ? '⚔' : '●')}</span>`,
          ),
    );
    const movable = availableMoves.has(province.id);
    const movementTarget =
      turnStatus.activeMovement?.toProvinceId === province.id;
    const label = `${province.name}, ${factionName(state.ownership[province.id] ?? '')}${siege ? `, oblężenie ${siege.turns}. rok` : ''}${movable ? ', możliwy ruch' : ''}`;
    return `<button type="button" class="campaign-province faction-${escapeHtml(state.ownership[province.id] ?? 'none')}${movable ? ' is-reachable' : ''}${armies.length ? ' has-army' : ''}${siege ? ' is-besieged' : ''}${movementTarget ? ' is-movement-target' : ''}" data-province-id="${escapeHtml(province.id)}" aria-label="${escapeHtml(label)}"${turnStatus.aiTurnActive ? ' disabled' : ''} style="left:${province.x / 9}%;top:${province.y / 6}%"><span class="campaign-province-name">${escapeHtml(province.name)}</span><span class="campaign-armies">${armies.join('')}</span>${siege ? '<span class="campaign-siege-marker">🏰</span>' : ''}</button>`;
  }).join('');
  const territoryLayer = renderTerritoryLayer(
    state,
    availableMoves,
    selectedArmy?.provinceId,
  );
  const territoryLegend = FACTION_DEFINITIONS.map(
    (faction) =>
      `<span><i style="--territory-color:${territoryColors[territoryFactionId(faction.id)].fill}"></i>${escapeHtml(faction.name)}</span>`,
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
      ? `<line class="campaign-movement-route faction-${escapeHtml(movement.factionId)} outcome-${movement.outcome}" x1="${movementFrom.x}" y1="${movementFrom.y}" x2="${movementTo.x}" y2="${movementTo.y}" marker-end="url(#campaign-movement-arrow)"/>`
      : '';
  const movementTokenMarkup =
    movement && movementFrom && movementTo &&
    movement.fromProvinceId !== movement.toProvinceId
      ? `<span class="campaign-marching-token faction-${escapeHtml(movement.factionId)}${movement.outcome === 'repelled' || movement.outcome === 'draw' ? ' is-repelled' : ''}" aria-hidden="true" style="--march-from-x:${movementFrom.x / 9}%;--march-from-y:${movementFrom.y / 6}%;--march-to-x:${movementTo.x / 9}%;--march-to-y:${movementTo.y / 6}%"><span>${escapeHtml(FACTION_DEFINITIONS.find((faction) => faction.id === movement.factionId)?.emblem ?? '⚔️')}</span></span>`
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
    return `<line x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}"/>`;
  }).join('');
  const armyButtons = state.armies[state.playerFactionId]
    .map((army) => {
      const province = provinceById.get(army.provinceId);
      const faction = FACTION_DEFINITIONS.find(
        (candidate) => candidate.id === state.playerFactionId,
      );
      const leader = faction?.leaders[army.leaderIndex]?.name.split(' — ')[0];
      return `<button type="button" class="campaign-army-choice${army.id === state.selectedArmyId ? ' selected' : ''}" data-army-id="${escapeHtml(army.id)}"${army.movedThisTurn || state.isOver || state.pendingReward || turnStatus.aiTurnActive ? ' disabled' : ''}>${escapeHtml(leader ?? 'Armia')} — ${escapeHtml(province?.name ?? army.provinceId)} · ${army.deckSize}/20 kart</button>`;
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
    ? `<section class="campaign-battle-report" role="status" aria-live="polite"><strong>${state.lastBattleReport.winner === 'draw' ? 'Remis w bitwie' : `Bitwę wygrała: ${escapeHtml(factionName(state.lastBattleReport.winner))}`}</strong>${state.lastBattleReport.losses.length ? `<ul>${state.lastBattleReport.losses.map((loss) => `<li>${escapeHtml(factionName(loss.factionId))}: strata ${loss.cardsLost} kart, talia ${loss.deckSize}/20${loss.retreatProvinceId ? ` · odwrót do ${escapeHtml(provinceById.get(loss.retreatProvinceId)?.name ?? loss.retreatProvinceId)}` : ''}</li>`).join('')}</ul>` : '<span>Bez strat.</span>'}</section>`
    : '';
  const ownedProvinceCount = CAMPAIGN_PROVINCES.filter(
    (province) => state.ownership[province.id] === state.playerFactionId,
  ).length;
  const factionArtwork = getGraphicUrl(`emblem_${state.playerFactionId}`);
  const factionBoardArtwork = getGraphicUrl(`bg_board_${state.playerFactionId}`);
  const musicEnabled = isMusicEnabled();
  const remainingMoveText =
    remainingPlayerMoves === 1
      ? '1 niewykorzystany ruch'
      : `${remainingPlayerMoves} ${
          remainingPlayerMoves % 10 >= 2 &&
          remainingPlayerMoves % 10 <= 4 &&
          (remainingPlayerMoves % 100 < 12 ||
            remainingPlayerMoves % 100 > 14)
            ? 'niewykorzystane ruchy'
            : 'niewykorzystanych ruchów'
        }`;
  const campaignEndMessage = state.isOver
    ? playerOwnsAllProvinces
      ? `👑 ZWYCIĘSTWO w roku ${state.year}! ${factionName(state.playerFactionId)} panuje nad całą Europą i Azją Mniejszą.`
      : '💀 Twoja nacja upadła. Kampania przegrana.'
    : '';
  const movementHint = selectedArmy
    ? `Kliknij podświetloną prowincję, aby wykonać ruch wybranej armii, lub zakończ rok, pomijając ${remainingMoveText}.`
    : allPlayerArmiesMoved
      ? 'Wszystkie armie wykonały ruch. Możesz zakończyć rok.'
      : `Wybierz armię na mapie lub zakończ rok, pomijając ${remainingMoveText}.`;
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
    <section class="campaign-screen campaign-active camp-theme-${escapeHtml(state.playerFactionId)}" style="--campaign-map-art: url('${escapeHtml(mapArtwork)}'); --campaign-board-art: url('${escapeHtml(factionBoardArtwork)}')">
      <header class="campaign-header">
        <div class="campaign-identity">
          <img src="${escapeHtml(factionArtwork)}" alt="">
          <div><p class="campaign-eyebrow">Wyprawa wojenna</p><h1>${escapeHtml(factionName(state.playerFactionId))}</h1><p>A.D. ${state.year} · ${season}</p></div>
        </div>
        <div class="campaign-header-actions">
          <button type="button" class="music-toggle" data-action="music-toggle" aria-label="${musicEnabled ? 'Wycisz muzykę' : 'Włącz muzykę'}" aria-pressed="${musicEnabled}" title="${musicEnabled ? 'Wycisz muzykę' : 'Włącz muzykę'}">${musicEnabled ? '♫' : '🔇'}</button>
          <button type="button" class="menu-btn" data-action="campaign-menu"${turnStatus.aiTurnActive ? ' disabled' : ''}>Menu</button>
        </div>
      </header>
      <p class="music-status" role="status" aria-live="polite"></p>
      <div class="campaign-layout">
        <div class="campaign-map-wrap">
          <span class="campaign-map-stamp">EUROPA · ${state.year}</span>
          <div class="campaign-map" role="group" aria-label="Mapa kampanii">
            ${territoryLayer}
            <svg class="campaign-routes" viewBox="0 0 900 600" aria-hidden="true"><defs><marker id="campaign-movement-arrow" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 z"/></marker></defs>${connectionLines}${activeRoute}</svg>
            ${provinceButtons}
            ${movementTokenMarkup}
          </div>
          ${movementStatusMarkup}
        </div>
        <aside class="campaign-panel">
          <div class="campaign-dominion">
            <div><span>Władza nad prowincjami</span><strong>${ownedProvinceCount}/${CAMPAIGN_PROVINCES.length}</strong></div>
            <div class="campaign-dominion-track" role="progressbar" aria-label="Udział kontrolowanych prowincji" aria-valuemin="0" aria-valuemax="${CAMPAIGN_PROVINCES.length}" aria-valuenow="${ownedProvinceCount}"><span style="width:${(ownedProvinceCount / CAMPAIGN_PROVINCES.length) * 100}%"></span></div>
          </div>
          <div class="campaign-territory-legend" aria-label="Legenda wpływów"><strong>Wpływy</strong>${territoryLegend}</div>
          <h2>Twoje armie</h2>
          <div class="campaign-armies-list">${armyButtons || '<p>Brak armii.</p>'}</div>
          <p class="campaign-movement-hint" aria-live="polite">${escapeHtml(movementHint)}</p>
          ${battleReportMarkup}
          ${movementHistoryMarkup}
          ${campaignEndMessage ? `<p class="campaign-finished" role="status">${escapeHtml(campaignEndMessage)}</p>` : ''}
          <button type="button" class="menu-btn primary" data-action="campaign-end-year"${!state.isOver && !state.pendingReward && !turnStatus.aiTurnActive ? '' : ' disabled'}>Koniec roku</button>
        </aside>
      </div>
      ${rewardMarkup}
    </section>`;

  const handleClick = (event: MouseEvent): void => {
    if (!(event.target instanceof Element)) return;
    const rewardButton =
      event.target.closest<HTMLButtonElement>('[data-reward-card]');
    if (rewardButton?.dataset.rewardCard) {
      actions.onChooseReward(rewardButton.dataset.rewardCard);
      return;
    }
    const armyButton = event.target.closest<HTMLButtonElement>('[data-army-id]');
    if (armyButton?.dataset.armyId) {
      actions.onSelectArmy(armyButton.dataset.armyId);
      return;
    }
    const provinceButton =
      event.target.closest<HTMLButtonElement>('[data-province-id]');
    if (provinceButton?.dataset.provinceId && availableMoves.has(provinceButton.dataset.provinceId)) {
      actions.onMove(provinceButton.dataset.provinceId);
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
    destroy: () => root.removeEventListener('click', handleClick),
  };
}
