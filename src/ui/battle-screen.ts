import { CARD_DEFINITIONS } from '../content/cards';
import { FACTION_DEFINITIONS } from '../content/factions';
import { TERRAIN_DEFINITIONS } from '../content/terrains';
import type {
  BattleAction,
  BattleRow,
  BattleState,
  CardInstance,
  PlayerId,
} from '../game/battle';
import { BattleActionError } from '../game/battle';
import {
  getBattleWinner,
  scoreBattleCard,
  scoreBattleRow,
  scoreBattleSide,
} from '../game/scoring';

const rows: readonly {
  id: BattleRow;
  icon: string;
  name: string;
}[] = [
  { id: 'siege', icon: '💣', name: 'Oblężenie' },
  { id: 'ranged', icon: '🏹', name: 'Dystans' },
  { id: 'close', icon: '⚔️', name: 'Walka Wręcz' },
];
const cardDefinitions = new Map(
  CARD_DEFINITIONS.map((definition) => [definition.id, definition]),
);
const factionDefinitions = new Map(
  FACTION_DEFINITIONS.map((definition) => [definition.id, definition]),
);
const terrainDefinitions = new Map(
  TERRAIN_DEFINITIONS.map((definition) => [definition.id, definition]),
);
const graphics = import.meta.glob<string>('../../assets/graphics/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});
const graphicsById = new Map(
  Object.entries(graphics).map(([path, url]) => [
    path.split('/').at(-1)?.replace(/\.webp$/, '') ?? '',
    url,
  ]),
);

function escapeHtml(value: string | number): string {
  return String(value).replace(/[&<>"']/g, (character) => {
    switch (character) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#39;';
      default:
        return character;
    }
  });
}

function cardDefinition(instance: CardInstance) {
  const definition = cardDefinitions.get(instance.definitionId);
  if (!definition) {
    throw new RangeError(`Unknown card definition: ${instance.definitionId}`);
  }
  return definition;
}

function cardArtwork(definitionId: string): string {
  const artwork =
    graphicsById.get(definitionId) ?? graphicsById.get('sp_clear');
  if (!artwork) throw new RangeError('Missing fallback card artwork');
  return artwork;
}

function factionDetails(state: BattleState, player: PlayerId) {
  const side = state.sides[player];
  const faction = factionDefinitions.get(side.factionId);
  if (!faction) throw new RangeError(`Unknown faction: ${side.factionId}`);
  const leader = faction.leaders.find(({ id }) => id === side.leaderId);
  if (!leader) throw new RangeError(`Unknown commander: ${side.leaderId}`);
  return { faction, leader };
}

function cardMarkup(
  state: BattleState,
  player: PlayerId,
  row: BattleRow | null,
  instance: CardInstance,
  selectedCardUid: string | null,
): string {
  const definition = cardDefinition(instance);
  const classes = [
    'card',
    row ? 'board-card' : 'hand-card',
    row === null && instance.uid === selectedCardUid ? 'selected' : '',
    definition.hero ? 'hero-card' : '',
    definition.traitor ? 'traitor-card' : '',
    definition.special ? 'special-card' : '',
    definition.factionSpecial ? 'faction-special-card' : '',
    definition.id === 'hist_nt_dzik' ? 'boar-card' : '',
    definition.unique && !definition.hero ? 'unique-hist' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const strength =
    row === null
      ? definition.str
      : scoreBattleCard(state, player, row, instance);
  const rowIcon =
    definition.row === 'close'
      ? '⚔️'
      : definition.row === 'ranged'
        ? '🏹'
        : definition.row === 'siege'
          ? '💣'
          : definition.row === 'agile'
            ? '🐎'
            : '';
  const badges = [
    rowIcon,
    definition.effectIcon && definition.effectIcon !== rowIcon
      ? definition.effectIcon
      : '',
    definition.unique && !definition.hero ? '★' : '',
    definition.traitor ? '☠️' : '',
  ]
    .filter(Boolean)
    .map(
      (badge) =>
        `<span class="c-badge" aria-hidden="true">${escapeHtml(badge)}</span>`,
    )
    .join('');
  const contents = `
    <img class="card-art" src="${escapeHtml(cardArtwork(definition.id))}" alt="" draggable="false">
    <div class="card-vignette"></div>
    <div class="card-str">${definition.traitor ? '🗡️' : escapeHtml(strength)}</div>
    <div class="card-badges">${badges}</div>
    <div class="card-plate">
      <div class="card-plate-name">${escapeHtml(definition.name)}</div>
      ${definition.armTag ? `<div class="card-plate-sub"><span class="card-plate-dot"></span>${escapeHtml(definition.armTag)}</div>` : ''}
    </div>`;

  if (row === null) {
    return `<button type="button" class="${classes}" data-action="select-card" data-card-uid="${escapeHtml(instance.uid)}" aria-label="Wybierz kartę ${escapeHtml(definition.name)}" aria-pressed="${instance.uid === selectedCardUid}">${contents}</button>`;
  }
  return `<div class="${classes}" data-side="${player}" data-row="${row}" data-card-uid="${escapeHtml(instance.uid)}" title="${escapeHtml(definition.desc ?? definition.name)}">${contents}</div>`;
}

function laneMarkup(
  state: BattleState,
  player: PlayerId,
  row: BattleRow,
): string {
  const side = state.sides[player];
  const rowInfo = rows.find((item) => item.id === row);
  if (!rowInfo) throw new RangeError(`Unknown battle row: ${row}`);
  const score = scoreBattleRow(state, player, row);
  const weather =
    row === 'close'
      ? state.weather.frost
        ? 'weather-frost'
        : ''
      : row === 'ranged'
        ? state.weather.fog
          ? 'weather-fog'
          : ''
        : state.weather.rain
          ? 'weather-rain'
          : '';
  const badges = [
    side.horn[row] ? '<span class="lane-pill lane-horn">📯×2</span>' : '',
    side.morale[row]
      ? `<span class="lane-pill lane-morale">${escapeHtml(side.morale[row])}</span>`
      : '',
    side.rowDebuff[row] > 0
      ? `<span class="lane-pill lane-debuff">☣️-${escapeHtml(side.rowDebuff[row])}</span>`
      : '',
    score.terrainDelta !== 0
      ? `<span class="lane-pill lane-terr">${score.terrainDelta > 0 ? '+' : ''}${escapeHtml(score.terrainDelta)}</span>`
      : '',
  ].join('');
  const cards = side.board[row]
    .map((instance) => cardMarkup(state, player, row, instance, null))
    .join('');
  const rowClass =
    player === 'ai' ? 'lane enemy-lane' : 'lane player-lane';
  const actionAttributes =
    player === 'player'
      ? 'data-action="play-row" role="button" tabindex="0"'
      : 'role="group"';

  return `<div class="${rowClass} ${weather}" data-side="${player}" data-row="${row}" ${actionAttributes} aria-label="${player === 'ai' ? 'Wróg' : 'Gracz'} — ${rowInfo.name}">
    <div class="lane-meta"><span class="lane-icon">${rowInfo.icon}</span><span class="lane-pts" id="pts-${player}-${row}" data-score="${score.total}">${score.total}</span><div class="lane-badges">${badges}</div></div>
    <div class="lane-cards" id="cards-${player}-${row}">${cards}</div>
  </div>`;
}

function gemsMarkup(count: number, player: PlayerId): string {
  return `<div class="gems" id="${player === 'player' ? 'playerGems' : 'enemyGems'}" aria-label="${escapeHtml(count)} klejnoty">${[0, 1]
    .map(
      (index) =>
        `<span class="gem${count <= index ? ' lost' : ''}"></span>`,
    )
    .join('')}</div>`;
}

function sideHeaderMarkup(state: BattleState, player: PlayerId): string {
  const side = state.sides[player];
  const { faction, leader } = factionDetails(state, player);
  const score = scoreBattleSide(state, player);
  const enemy = player === 'ai';
  return `<div class="${enemy ? 'hud-enemy' : 'player-stats'}">
    <div class="hud-score${enemy ? ' enemy' : ''}" id="${enemy ? 'enemyTotalScore' : 'playerTotalScore'}" data-score="${score}">${score}</div>
    <div class="side-info">
      <div class="side-name">${escapeHtml(faction.emblem)} ${escapeHtml(faction.name)}${side.passed ? ' (PAS)' : ''}</div>
      ${gemsMarkup(side.gems, player)}
      <div class="hud-sub">Ręka: ${side.hand.length} • Talia: ${side.deck.length}</div>
      <div class="hud-sub">${escapeHtml(leader.name)}</div>
    </div>
  </div>`;
}

export function renderBattleScreen(
  state: BattleState,
  selectedCardUid: string | null = null,
  errorMessage = '',
): string {
  const terrain = terrainDefinitions.get(state.terrainId);
  if (!terrain) throw new RangeError(`Unknown terrain: ${state.terrainId}`);
  const playerHand = state.sides.player.hand
    .map((instance) =>
      cardMarkup(state, 'player', null, instance, selectedCardUid),
    )
    .join('');
  const weather = [
    state.weather.frost ? '<span class="w-pill">❄️</span>' : '',
    state.weather.fog ? '<span class="w-pill">🌫️</span>' : '',
    state.weather.rain ? '<span class="w-pill">🌧️</span>' : '',
  ].join('');
  const playerReserve = state.sides.player.reserve
    ? `<span class="res-pill reserve-pill">🕶️ Odwód (${state.sides.player.reserve.row})</span>`
    : '';
  const enemyReserve = state.sides.ai.reserve
    ? '<span class="res-pill reserve-pill">🕶️ Odwód wroga</span>'
    : '';
  const roundAction =
    state.phase === 'ROUND_PENDING'
      ? '<button type="button" class="action-pill round-btn" data-action="end-round">Rozstrzygnij rundę</button>'
      : state.phase === 'ROUND_END'
        ? '<button type="button" class="action-pill round-btn" data-action="start-next-round">Następna runda</button>'
        : '';

  return `<section id="gameScreen" class="screen active">
    <div class="ui-error" role="alert"${errorMessage ? '' : ' hidden'}>${escapeHtml(errorMessage)}</div>
    <header class="top-hud">
      ${sideHeaderMarkup(state, 'ai')}
      <div class="hud-controls"><span class="round-badge" id="roundBadge">R${state.round}</span><span class="phase-label">${escapeHtml(state.phase)}</span></div>
    </header>
    <main class="battlefield">
      <div class="board-half" id="enemyHalf">${laneMarkup(state, 'ai', 'siege')}${laneMarkup(state, 'ai', 'ranged')}${laneMarkup(state, 'ai', 'close')}</div>
      <div class="center-strip"><span class="ticker-text">📜 Runda ${state.round}</span><span class="weather-pills" id="weatherPills">${weather}</span></div>
      <div class="board-half" id="playerHalf">${laneMarkup(state, 'player', 'close')}${laneMarkup(state, 'player', 'ranged')}${laneMarkup(state, 'player', 'siege')}</div>
    </main>
    <footer class="player-console">
      <div class="player-bar">
        ${sideHeaderMarkup(state, 'player')}
        <div class="player-actions">${roundAction}<button type="button" class="action-pill pass-btn" id="passBtn" data-action="pass" ${state.activePlayer !== 'player' || state.sides.player.passed ? 'disabled' : ''}>${state.sides.player.passed ? '✓ Pas' : '🏳️ Pasuj'}</button></div>
      </div>
      <div class="tactical-res-bar">
        <span class="res-pill terrain-pill" id="hudTerrainPill" title="${escapeHtml(terrain.desc)}">${escapeHtml(terrain.icon)} ${escapeHtml(terrain.name)}</span>
        <span class="res-pill" id="hudFireBtn">🔥 Ogień: ${state.sides.player.fireTokens}/3</span>
        <span class="res-pill" id="hudPowderPill">💥 Proch: ${state.sides.player.powder}/3</span>
        ${playerReserve}${enemyReserve}
      </div>
      <div class="hand-dock">
        <div class="hand-viewport"><div class="hand-strip" id="playerHand">${playerHand}</div></div>
      </div>
    </footer>
  </section>`;
}

export interface BattleScreenController {
  update(state: BattleState): void;
  destroy(): void;
}

export function mountBattleScreen(
  root: HTMLElement,
  initialState: BattleState,
  onAction: (action: BattleAction) => BattleState,
): BattleScreenController {
  let state = initialState;
  let selectedCardUid: string | null = null;
  let errorMessage = '';

  const render = () => {
    root.innerHTML = renderBattleScreen(state, selectedCardUid, errorMessage);
  };
  const dispatch = (action: BattleAction) => {
    try {
      state = onAction(action);
      selectedCardUid = null;
      errorMessage = '';
    } catch (error) {
      if (!(error instanceof BattleActionError || error instanceof RangeError)) {
        throw error;
      }
      errorMessage = error.message;
    }
    render();
  };
  const handleClick = (event: MouseEvent) => {
    if (!(event.target instanceof Element)) return;
    const control = event.target.closest<HTMLElement>('[data-action]');
    if (!control || !root.contains(control)) return;

    switch (control.dataset.action) {
      case 'select-card':
        selectedCardUid = control.dataset.cardUid ?? null;
        errorMessage = '';
        render();
        return;
      case 'play-row': {
        const row = control.dataset.row;
        if (
          control.dataset.side !== 'player' ||
          !selectedCardUid ||
          (row !== 'close' && row !== 'ranged' && row !== 'siege')
        ) {
          return;
        }
        dispatch({
          type: 'PLAY_CARD',
          actor: 'player',
          cardUid: selectedCardUid,
          row,
        });
        return;
      }
      case 'pass':
        dispatch({ type: 'PASS', actor: 'player' });
        return;
      case 'end-round':
        dispatch({ type: 'END_ROUND' });
        return;
      case 'start-next-round':
        dispatch({
          type: 'START_NEXT_ROUND',
          winner: getBattleWinner(state),
        });
        return;
    }
  };

  root.addEventListener('click', handleClick);
  render();

  return {
    update(nextState) {
      state = nextState;
      selectedCardUid = null;
      errorMessage = '';
      render();
    },
    destroy() {
      root.removeEventListener('click', handleClick);
      root.replaceChildren();
    },
  };
}
