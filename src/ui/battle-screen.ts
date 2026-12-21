import { CARD_DEFINITIONS } from '../content/cards';
import { FACTION_DEFINITIONS } from '../content/factions';
import { TERRAIN_DEFINITIONS } from '../content/terrains';
import {
  availableManeuverActions,
  canUseLeader,
  getMulliganLimit,
} from '../game/battle';
import type {
  BattleAction,
  BattleActionResult,
  BattleEvent,
  BattleOrder,
  BattleRow,
  BattleState,
  CardInstance,
  PlayerId,
} from '../game/battle';
import { BattleActionError } from '../game/battle';
import { battleEventsToLog, type BattleLogEntry } from '../game/log';
import { previewBattleAction } from '../game/preview';
import {
  getMoraleInfo,
  scoreBattleCard,
  scoreBattleRow,
  scoreBattleSide,
} from '../game/scoring';
import { isMusicEnabled } from '../audio/music';
import { getGraphicUrl, getOptionalGraphicUrl } from './artwork';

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
const boardArtworkByFaction: Readonly<Record<string, string>> = {
  poland: 'bg_board_poland',
  france: 'bg_board_france',
  spain: 'bg_board_spain',
  ottoman: 'bg_board_ottoman',
  barbarian: 'bg_table',
};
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
  artillerySourceUid?: string,
  mulliganSelected = false,
): string {
  const definition = cardDefinition(instance);
  const faction = factionDefinitions.get(definition.faction);
  const artwork = getOptionalGraphicUrl(definition.id);
  const classes = [
    'card',
    row ? 'board-card' : 'hand-card',
    row === null && (instance.uid === selectedCardUid || mulliganSelected) ? 'selected' : '',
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
    ${artwork ? `<img class="card-art" data-card-art src="${escapeHtml(artwork)}" alt="${escapeHtml(definition.name)}" draggable="false">` : ''}
    <div class="card-art-placeholder"${artwork ? ' hidden' : ''}><span>${escapeHtml(faction?.emblem ?? '🃏')} ${escapeHtml(faction?.name ?? 'Neutralna')}</span><strong>${escapeHtml(definition.name)}</strong></div>
    ${definition.artillery ? `<div class="artillery-charges" aria-label="Ładunki ${instance.charges ?? definition.charges}">${Array.from({ length: definition.charges ?? 0 }, (_, i) => `<span class="${i < (instance.charges ?? definition.charges ?? 0) ? 'loaded' : 'spent'}">●</span>`).join('')}</div>` : ''}
    <div class="card-vignette"></div>
    <div class="card-str">${definition.traitor ? '🗡️' : escapeHtml(strength)}</div>
    <div class="card-badges">${badges}</div>
    <div class="card-plate">
      <div class="card-plate-name">${escapeHtml(definition.name)}</div>
      ${definition.armTag ? `<div class="card-plate-sub"><span class="card-plate-dot"></span>${escapeHtml(definition.armTag)}</div>` : ''}
    </div>`;

  if (row === null) {
    if (mulliganSelected || state.phase === 'MULLIGAN') {
      const selected = mulliganSelected;
      return `<button type="button" class="${classes} mulligan-card${selected ? ' mulligan-picked' : ''}" data-action="toggle-mulligan-card" data-card-uid="${escapeHtml(instance.uid)}" aria-label="Wymień kartę ${escapeHtml(definition.name)}" aria-pressed="${selected}">${contents}</button>`;
    }
    const canDrag =
      player === 'player' &&
      state.phase === 'PLAYER_TURN' &&
      state.activePlayer === 'player' &&
      !state.sides.player.passed;
    const artilleryDetails = definition.artillery
      ? `title="${escapeHtml([definition.desc, definition.lore].filter(Boolean).join(' ') || definition.name)}"`
      : '';
    return `<button type="button" class="${classes}" data-action="select-card" data-card-uid="${escapeHtml(instance.uid)}" draggable="${canDrag}" aria-label="Wybierz kartę ${escapeHtml(definition.name)}" aria-pressed="${instance.uid === selectedCardUid}" ${artilleryDetails}>${contents}</button>`;
  }
  if (player === 'ai' && artillerySourceUid && !definition.special && !definition.traitor) {
    const source = state.sides.player.board.siege.find((card) => card.uid === artillerySourceUid);
    if (source) {
      const sourceDefinition = cardDefinition(source);
      const preview = previewBattleAction(state, { type: 'FIRE_ARTILLERY', actor: 'player', sourceCardUid: source.uid, target: 'ai', row, cardUid: instance.uid });
      const after = preview.state.sides.ai.board[row].find((candidate) => candidate.uid === instance.uid);
      const beforeStrength = scoreBattleCard(state, 'ai', row, instance);
      const afterStrength = after ? scoreBattleCard(preview.state, 'ai', row, after) : 0;
      return `<button type="button" class="${classes} artillery-target-card" data-side="ai" data-row="${row}" data-action="choose-artillery-target" data-card-uid="${escapeHtml(instance.uid)}" aria-label="Cel: ${escapeHtml(definition.name)}, ${beforeStrength} do ${afterStrength}${after ? '' : ', zejdzie ze stołu'}"><span class="artillery-target-preview">${beforeStrength} → ${afterStrength}${!after ? ' · zniszczenie' : ''}</span>${contents}${sourceDefinition.id === 'hist_os_wielka_bombarda' ? '<span class="artillery-target-warning">Morale oblężenia −1</span>' : ''}</button>`;
    }
  }
  return `<div class="${classes}" data-side="${player}" data-row="${row}" data-card-uid="${escapeHtml(instance.uid)}" title="${escapeHtml([definition.desc, definition.lore].filter(Boolean).join(' ') || definition.name)}">${contents}</div>`;
}

function laneMarkup(
  state: BattleState,
  player: PlayerId,
  row: BattleRow,
  artillerySourceUid?: string,
): string {
  const side = state.sides[player];
  const rowInfo = rows.find((item) => item.id === row);
  if (!rowInfo) throw new RangeError(`Unknown battle row: ${row}`);
  const score = scoreBattleRow(state, player, row);
  const morale = getMoraleInfo(side.morale[row]);
  const moraleDelta =
    morale.delta > 0 ? `+${morale.delta}` : String(morale.delta);
  const moraleLabel =
    morale.delta === 0 ? morale.name : `${morale.name} ${moraleDelta}`;
  const moraleClass =
    morale.level > 0 ? 'pos' : morale.level < 0 ? 'neg' : 'neutral';
  const moraleTitle = `Morale rzędu (${morale.level}): ${morale.name} — ${moraleDelta}`;
  const moraleBadge =
    morale.level !== 0 || score.hasUnits
      ? `<span class="lane-pill lane-morale ${moraleClass}" title="${escapeHtml(moraleTitle)}">${escapeHtml(moraleLabel)}</span>`
      : '';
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
    side.horn[row] ? '<span class="lane-pill lane-horn">📯 +2</span>' : '',
    moraleBadge,
    side.rowDebuff[row] > 0
      ? `<span class="lane-pill lane-debuff">☣️-${escapeHtml(side.rowDebuff[row])}</span>`
      : '',
    score.terrainDelta !== 0
      ? `<span class="lane-pill lane-terr">${score.terrainDelta > 0 ? '+' : ''}${escapeHtml(score.terrainDelta)}</span>`
      : '',
  ].join('');
  const cards = side.board[row]
    .map((instance) => {
      const def = cardDefinition(instance);
      const hasArtilleryTarget = state.sides.ai.board.close.concat(state.sides.ai.board.ranged, state.sides.ai.board.siege).some((candidate) => !cardDefinition(candidate).special && !cardDefinition(candidate).traitor);
      const button = player === 'player' && def.artillery
        ? `<button type="button" class="action-pill artillery-fire" data-action="fire-artillery" data-card-uid="${escapeHtml(instance.uid)}" title="${state.activePlayer !== 'player' ? 'Nie Twoja tura' : side.passed ? 'Po pasie niedostępny' : (instance.charges ?? 0) <= 0 ? 'Brak ładunków' : side.powder < (def.shotCost ?? 1) ? 'Za mało Prochu' : side.artilleryShotUsedRound ? 'Strzał oddany w tej rundzie' : !hasArtilleryTarget ? 'Brak celu' : 'Wybierz cel'}" ${state.activePlayer !== 'player' || side.passed || (instance.charges ?? 0) <= 0 || side.powder < (def.shotCost ?? 1) || side.artilleryShotUsedRound || !hasArtilleryTarget ? 'disabled' : ''}>🎯 Celuj</button>`
        : '';
      return cardMarkup(state, player, row, instance, null, artillerySourceUid) + button;
    })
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
      <div class="powder-meter" role="img" aria-label="Proch: ${side.powder}/3. Strzał artylerii kosztuje 1, ciężkie działa 2. +1 na start Rundy 2 i 3." title="Proch: ${side.powder}/3. Strzał artylerii kosztuje 1, ciężkie działa 2. +1 na start Rundy 2 i 3.${side.powder === 3 ? ' Proch pełny, nadwyżka przepada.' : ''}"><strong>Proch</strong><span class="powder-segments">${[0,1,2].map((i) => `<i class="powder-segment${i < side.powder ? ' full' : ''}${side.powder === 3 ? ' capped' : ''}"><svg viewBox="0 0 20 24" aria-hidden="true"><path d="M7 2h6v3l3 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7l3-2zM7 5h6M5 10h10"/></svg></i>`).join('')}</span><b>${side.powder}/3</b></div>
      <div class="hud-sub">${escapeHtml(leader.name)}</div>
    </div>
  </div>`;
}

interface PlaySelection {
  row: BattleRow;
  targetCardUid?: string;
  targetCardUids?: string[];
  targetPosition?: number;
  targetPositions?: number[];
  salwaTargetUid?: string;
  discardCardUid?: string;
  swapHandCardUid?: string;
  marketChoice?: 'powder' | 'scout';
  portChoice?: 'powder' | 'exchange' | 'skip';
  spendFireBoost?: boolean;
  artillerySourceUid?: string;
}

type BattleConfirmation =
  | { type: 'leader' }
  | { type: 'order'; order: BattleOrder };

function playCardAction(
  cardUid: string,
  selection: PlaySelection,
): BattleAction {
  return {
    type: 'PLAY_CARD',
    actor: 'player',
    cardUid,
    row: selection.row,
    ...(selection.targetCardUid
      ? { targetCardUid: selection.targetCardUid }
      : {}),
    ...(selection.targetCardUids
      ? { targetCardUids: selection.targetCardUids }
      : {}),
    ...(selection.targetPositions
      ? { targetPositions: selection.targetPositions }
      : {}),
    ...(selection.targetPosition !== undefined
      ? { targetPosition: selection.targetPosition }
      : {}),
    ...(selection.salwaTargetUid
      ? { salwaTargetUid: selection.salwaTargetUid }
      : {}),
    ...(selection.discardCardUid
      ? { discardCardUid: selection.discardCardUid }
      : {}),
    ...(selection.swapHandCardUid
      ? { swapHandCardUid: selection.swapHandCardUid }
      : {}),
    ...(selection.marketChoice
      ? { marketChoice: selection.marketChoice }
      : {}),
    ...(selection.portChoice
      ? {
          portChoice:
            selection.portChoice === 'skip'
              ? 'exchange'
              : selection.portChoice,
        }
      : {}),
    ...(selection.spendFireBoost ? { spendFireBoost: true } : {}),
  };
}

const rowChoiceAbilities = new Set([
  'horn',
  'hist_tyfus',
  'hist_cabinet_noir',
  'hist_kontrmarsz',
]);

const targetAbilities = new Set([
  'decoy',
  'hist_conde',
  'hist_deliler',
  'hist_galeon',
  'hist_herreruelos',
  'hist_humbaraci',
  'hist_lisowczycy',
  'hist_potosi',
  'hist_tatarzy_kr',
  'hist_kontrmarsz',
  'sp_white_flag',
  'sp_aztec_gold',
]);

function isBattleRow(value: string | undefined): value is BattleRow {
  return value === 'close' || value === 'ranged' || value === 'siege';
}

function cardRows(definition: ReturnType<typeof cardDefinition>): BattleRow[] {
  if (definition.row === 'agile') return ['close', 'ranged'];
  if (rowChoiceAbilities.has(definition.ability)) {
    return ['close', 'ranged', 'siege'];
  }
  if (
    definition.row === 'close' ||
    definition.row === 'ranged' ||
    definition.row === 'siege'
  ) {
    return [definition.row];
  }
  return ['close'];
}

function selectionButton(
  action: string,
  label: string,
  value?: string | number,
  selected = false,
  disabled = false,
  index?: number,
): string {
  const valueAttribute =
    value === undefined ? '' : ` data-value="${escapeHtml(value)}"`;
  const indexAttribute = index === undefined ? '' : ` data-index="${index}"`;
  return `<button type="button" class="action-pill selection-option${selected ? ' selected-option' : ''}" data-action="${action}"${valueAttribute}${indexAttribute} aria-pressed="${selected}"${disabled ? ' disabled' : ''}>${escapeHtml(label)}</button>`;
}

const orderDescriptions: Record<
  BattleOrder,
  { icon: string; label: string; description: string }
> = {
  natarcie: {
    icon: '📯',
    label: 'Natarcie',
    description:
      'Pierwsza nie-bohaterska jednostka zagrana do Walki Wręcz w tej rundzie otrzymuje +3 siły.',
  },
  salwa: {
    icon: '🏹',
    label: 'Salwa',
    description:
      'Pierwsza jednostka zagrana do Dystansu albo Oblężenia w tej rundzie zadaje 2 obrażenia wybranej nie-bohaterskiej wrogiej jednostce (działają Osłona strzelców, Las i Bastion Vaubana).',
  },
  manewr: {
    icon: '⇄',
    label: 'Manewr',
    description:
      'Raz w tej rundzie (nie zużywa zagrania karty): przenieś własną przesuwalną nie-bohaterską jednostkę do innego dozwolonego rzędu (Zręczna: Walka Wręcz↔Dystans; inne: sąsiedni rząd) albo wymień 1 kartę z ręki z własną talią.',
  },
};

function orderSelectionMarkup(state: BattleState): string {
  const side = state.sides.player;
  if (
    state.activePlayer !== 'player' ||
    state.phase !== 'PLAYER_TURN' ||
    side.passed ||
    side.activeOrder !== null ||
    Object.values(side.board).some((row) => row.length > 0)
  ) {
    return '';
  }

  const orders: Array<{ id: BattleOrder; label: string }> = [
    { id: 'natarcie', label: '📯 Natarcie' },
    { id: 'salwa', label: '🏹 Salwa' },
    { id: 'manewr', label: '⇄ Manewr' },
  ];
  const available = orders.filter((order) => !side.ordersUsed[order.id]);
  if (available.length === 0) return '';

  return `<div class="selection-panel order-panel" aria-label="Wybór rozkazu"><strong>Wybierz rozkaz na tę rundę (każdy dostępny raz na bitwę)</strong><div class="selection-group">${available
    .map(({ id }) => {
      const { icon, label, description } = orderDescriptions[id];
      return `<button type="button" class="action-pill selection-option order-option" data-action="choose-order" data-value="${id}"><span class="order-option-title">${icon} ${label}</span><span class="order-description">${escapeHtml(description)}</span></button>`;
    })
    .join('')}</div></div>`;
}

function confirmationMarkup(confirmation: BattleConfirmation | null): string {
  if (!confirmation) return '';
  const message =
    confirmation.type === 'leader'
      ? 'Użyć zdolności Dowódcy?'
      : `Potwierdź rozkaz: ${orderDescriptions[confirmation.order].label}?`;
  return `<div class="selection-panel confirmation-panel" role="group" aria-label="Potwierdzenie wyboru"><strong>${escapeHtml(message)}</strong><div class="selection-group"><button type="button" class="action-pill selection-option" data-action="confirm-selection">Potwierdź</button><button type="button" class="action-pill selection-option" data-action="cancel-selection">Anuluj</button></div></div>`;
}

function maneuverPanelMarkup(state: BattleState): string {
  const side = state.sides.player;
  if (
    state.activePlayer !== 'player' ||
    state.phase !== 'PLAYER_TURN' ||
    side.passed ||
    side.activeOrder !== 'manewr' ||
    side.orderTriggered
  ) {
    return '';
  }

  const actions = availableManeuverActions(state, 'player');
  if (actions.length === 0) {
    return '<div class="selection-panel" aria-label="Manewr"><strong>⇄ Brak jednostek do przeniesienia i kart w talii do wymiany.</strong></div>';
  }

  const buttons = actions.map((action) => {
    const operation = action.operation;
    if (operation.type === 'move') {
      const sourceRow = (['close', 'ranged', 'siege'] as const).find((row) =>
        side.board[row].some(
          (instance) => instance.uid === operation.cardUid,
        ),
      );
      if (!sourceRow) {
        throw new RangeError(
          `Maneuver unit ${operation.cardUid} is not on the board`,
        );
      }
      const instance = side.board[sourceRow].find(
        (card) => card.uid === operation.cardUid,
      );
      if (!instance) {
        throw new RangeError(
          `Maneuver unit ${operation.cardUid} is not on the board`,
        );
      }
      const sourceName = rows.find((row) => row.id === sourceRow)?.name;
      const destinationName = rows.find(
        (row) => row.id === operation.toRow,
      )?.name;
      if (!sourceName || !destinationName) {
        throw new RangeError('Could not render a maneuver destination');
      }
      return `<button type="button" class="action-pill selection-option" data-action="maneuver-move" data-card-uid="${escapeHtml(instance.uid)}" data-to-row="${operation.toRow}">⇄ ${escapeHtml(cardDefinition(instance).name)}: ${escapeHtml(sourceName)} → ${escapeHtml(destinationName)}</button>`;
    }

    const instance = side.hand.find(
      (card) => card.uid === operation.handCardUid,
    );
    if (!instance) {
      throw new RangeError(
        `Maneuver hand card ${operation.handCardUid} is unavailable`,
      );
    }
    return `<button type="button" class="action-pill selection-option" data-action="maneuver-exchange" data-card-uid="${escapeHtml(instance.uid)}" data-deck-card-uid="${escapeHtml(operation.deckCardUid)}">🃏 Wymień ${escapeHtml(cardDefinition(instance).name)} z talią</button>`;
  });

  return `<div class="selection-panel maneuver-panel" aria-label="Manewr"><strong>⇄ Manewr — nie zużywa zagrania karty</strong><div class="selection-group">${buttons.join('')}</div></div>`;
}

function mulliganMarkup(state: BattleState, selected: ReadonlySet<string>): string {
  if (state.phase !== 'MULLIGAN') return '';
  const limit = getMulliganLimit(state);
  const cards = state.sides.player.hand.map((card) => {
    return cardMarkup(state, 'player', null, card, null, undefined, selected.has(card.uid));
  }).join('');
  return `<div class="mulligan-modal-backdrop"><section class="mulligan-modal" role="dialog" aria-modal="true" aria-label="Wymiana kart"><header class="mulligan-modal-head"><h2>Wymiana kart — Runda ${state.round}</h2><span class="mulligan-count">Zaznaczono: ${selected.size} / ${limit}</span></header><p class="mulligan-hint">Zaznacz do ${limit} kart do wymiany. Zamienniki pochodzą z Twojej talii. Przytrzymaj kartę, aby zobaczyć szczegóły.</p><div class="mulligan-grid">${cards}</div><footer class="mulligan-modal-foot"><button type="button" class="action-pill round-btn" data-action="finish-mulligan">${selected.size ? `🔄 Wymień zaznaczone (${selected.size}/${limit}) i walcz!` : `⚔️ Bez wymiany — walcz! (Runda ${state.round})`}</button></footer></section></div>`;
}

function targetCandidates(
  state: BattleState,
  ability: string,
  salwa = false,
): Array<{ uid: string; label: string }> {
  if (!salwa && !targetAbilities.has(ability)) return [];
  if (
    !salwa &&
    ability === 'hist_conde' &&
    (state.sides.player.fireTokens <= 0 ||
      state.sides.ai.board.close.every(
        (instance) => cardDefinition(instance).hero,
      ))
  ) {
    return [];
  }
  if (
    !salwa &&
    ability === 'hist_deliler' &&
    (state.sides.ai.morale.close > 0 ||
      state.sides.ai.board.close.every(
        (instance) => cardDefinition(instance).hero,
      ))
  ) {
    return [];
  }
  const opposingSide = state.sides.ai;
  const ownSide = state.sides.player;
  const targetRows: BattleRow[] = salwa
    ? ['close', 'ranged', 'siege']
    : ability === 'hist_herreruelos'
      ? ['ranged']
      : ability === 'decoy' || ability === 'sp_white_flag'
        ? ['close', 'ranged', 'siege']
        : ability === 'hist_kontrmarsz'
          ? ['close', 'ranged', 'siege']
      : ability === 'hist_conde' || ability === 'hist_deliler'
        ? ['close']
        : ability === 'hist_lisowczycy' || ability === 'hist_tatarzy_kr'
          ? ['ranged']
          : ['close', 'ranged', 'siege'];
  const owner =
    !salwa &&
    (ability === 'hist_herreruelos' ||
      ability === 'decoy' ||
    ability === 'sp_white_flag' ||
    ability === 'hist_kontrmarsz')
      ? ownSide
      : opposingSide;

  return targetRows.flatMap((row) =>
    owner.board[row]
      .filter((instance) => {
        const definition = cardDefinition(instance);
        if (definition.hero) return false;
        if (salwa) return !definition.special && !definition.traitor;
        if (
          ability === 'hist_herreruelos' ||
          ability === 'decoy' ||
          ability === 'sp_white_flag' ||
          ability === 'hist_kontrmarsz'
        ) {
          return !definition.immovable;
        }
        if (
          ability === 'hist_potosi' ||
          ability === 'sp_aztec_gold'
        ) {
          return (
            row === 'ranged' &&
            !definition.immovable &&
            scoreBattleCard(state, 'ai', row, instance) <= 6
          );
        }
        return true;
      })
      .map((instance) => ({
        uid: instance.uid,
        label: `${cardDefinition(instance).name} — ${rows.find((item) => item.id === row)?.name ?? row}`,
      })),
  );
}

function nextCountermarchPositions(
  state: BattleState,
  selection: PlaySelection,
): Array<{ position: number; label: string }> | null {
  const targets = selection.targetCardUids ?? [];
  const boards: Record<BattleRow, CardInstance[]> = {
    close: [...state.sides.player.board.close],
    ranged: [...state.sides.player.board.ranged],
    siege: [...state.sides.player.board.siege],
  };

  for (const [index, targetUid] of targets.entries()) {
    const targetRow = (['close', 'ranged', 'siege'] as const).find((row) =>
      boards[row].some((instance) => instance.uid === targetUid),
    );
    if (!targetRow) return null;
    const rowCards = boards[targetRow];
    const targetIndex = rowCards.findIndex(
      (instance) => instance.uid === targetUid,
    );
    const [target] = rowCards.splice(targetIndex, 1);
    if (!target) return null;

    const chosenPosition = selection.targetPositions?.[index];
    if (chosenPosition === undefined) {
      return Array.from({ length: rowCards.length + 1 }, (_, position) => {
        const label =
          rowCards.length === 0
            ? 'Jedyna karta'
            : position === 0
              ? `Początek — przed ${cardDefinition(rowCards[0]).name}`
              : position === rowCards.length
                ? `Koniec — za ${cardDefinition(rowCards[position - 1]).name}`
                : `Między ${cardDefinition(rowCards[position - 1]).name} i ${cardDefinition(rowCards[position]).name}`;
        return { position, label };
      });
    }
    if (chosenPosition < 0 || chosenPosition > rowCards.length) return null;
    rowCards.splice(chosenPosition, 0, target);
  }
  return null;
}

function playSelectionMarkup(
  state: BattleState,
  selectedCardUid: string | null,
  selection: PlaySelection | null,
): string {
  if (selection?.artillerySourceUid) return '';
  if (!selectedCardUid || !selection) return '';
  const selectedCard = state.sides.player.hand.find(
    (instance) => instance.uid === selectedCardUid,
  );
  if (!selectedCard) return '';
  const definition = cardDefinition(selectedCard);
  const ability = definition.ability;
  const controls: string[] = [];

  const availableRows = cardRows(definition);
  if (availableRows.length > 1) {
    controls.push(
      `<div class="selection-group" aria-label="Wybierz rząd">${availableRows
        .map((row) =>
          selectionButton(
            'choose-row',
            rows.find((item) => item.id === row)?.name ?? row,
            row,
            selection.row === row,
          ),
        )
        .join('')}</div>`,
    );
  }

  if (ability === 'hist_markietanka') {
    controls.push(
      `<div class="selection-group" aria-label="Wybierz wsparcie">${selectionButton('choose-market', '💥 +1 Proch', 'powder', selection.marketChoice === 'powder', state.sides.player.powder >= 3)}${selectionButton('choose-market', '🕶️ Podejrzyj odwód', 'scout', selection.marketChoice === 'scout')}</div>`,
    );
  }
  if (ability === 'hist_galeon' && state.terrainId === 'port') {
    const hasExchange =
      state.sides.player.hand.length > 1 &&
      state.sides.player.deck.length > 0;
    const noPortOption =
      state.sides.player.powder >= 3 && !hasExchange;
    controls.push(
      `<div class="selection-group" aria-label="Premia Portu">${selectionButton('choose-port', '💥 +1 Proch', 'powder', selection.portChoice === 'powder', state.sides.player.powder >= 3)}${selectionButton('choose-port', '🃏 Wymień kartę', 'exchange', selection.portChoice === 'exchange', !hasExchange)}${noPortOption ? selectionButton('choose-port', '✓ Pomiń', 'skip', selection.portChoice === 'skip') : ''}</div>`,
    );
  }

  const effectTargets = targetCandidates(state, ability);
  if (effectTargets.length > 0) {
    controls.push(
      `<div class="selection-group" aria-label="${ability === 'sp_white_flag' ? 'Wybierz do dwóch jednostek' : 'Wybierz cel'}">${effectTargets
        .map(({ uid, label }) =>
          selectionButton(
            'choose-target',
            label,
            uid,
            ability === 'sp_white_flag' || ability === 'hist_kontrmarsz'
              ? selection.targetCardUids?.includes(uid) ?? false
              : selection.targetCardUid === uid,
          ),
        )
        .join('')}</div>`,
    );
  }

  if (ability === 'hist_herreruelos' && selection.targetCardUid) {
    const ranged = state.sides.player.board.ranged.filter(
      (instance) => instance.uid !== selection.targetCardUid,
    );
    const positions = Array.from({ length: ranged.length + 1 }, (_, index) => {
      const label =
        ranged.length === 0
          ? 'Jedyna karta'
          : index === 0
            ? `Początek — przed ${cardDefinition(ranged[0]).name}`
            : index === ranged.length
              ? `Koniec — za ${cardDefinition(ranged[index - 1]).name}`
              : `Między ${cardDefinition(ranged[index - 1]).name} i ${cardDefinition(ranged[index]).name}`;
      return selectionButton(
        'choose-position',
        label,
        index,
        selection.targetPosition === index,
      );
    });
    controls.push(
      `<div class="selection-group" aria-label="Wybierz pozycję">${positions.join('')}</div>`,
    );
  }

  if (
    ability === 'hist_kontrmarsz' &&
    (selection.targetCardUids?.length ?? 0) > 0
  ) {
    const positions = nextCountermarchPositions(state, selection);
    if (positions) {
      const positionIndex = selection.targetPositions?.length ?? 0;
      controls.push(
        `<div class="selection-group" aria-label="Wybierz pozycję kontrmarszu">${positions
          .map(({ position, label }) =>
            selectionButton(
              'choose-countermarch-position',
              label,
              position,
              false,
              false,
              positionIndex,
            ),
          )
          .join('')}</div>`,
      );
    }
  }

  if (
    ability === 'hist_galeon' &&
    selection.portChoice === 'exchange' &&
    state.sides.player.hand.length > 1 &&
    state.sides.player.deck.length > 0
  ) {
    controls.push(
      `<div class="selection-group" aria-label="Wybierz kartę do wymiany">${state.sides.player.hand
        .filter((instance) => instance.uid !== selectedCardUid)
        .map((instance) =>
          selectionButton(
            'choose-discard',
            cardDefinition(instance).name,
            instance.uid,
            selection.discardCardUid === instance.uid,
          ),
        )
        .join('')}</div>`,
    );
  }

  if (
    ability === 'hist_cabinet_noir' &&
    state.sides.player.hand.length > 1 &&
    state.sides.player.deck.length > 0
  ) {
    controls.push(
      `<div class="selection-group" aria-label="Wybierz kartę do wymiany">${state.sides.player.hand
        .filter((instance) => instance.uid !== selectedCardUid)
        .map((instance) =>
          selectionButton(
            'choose-swap',
            cardDefinition(instance).name,
            instance.uid,
            selection.swapHandCardUid === instance.uid,
          ),
        )
        .join('')}</div>`,
    );
  }

  const salwaIsActive =
    state.sides.player.activeOrder === 'salwa' &&
    !state.sides.player.orderTriggered &&
    (selection.row === 'ranged' || selection.row === 'siege');
  const salwaTargets = salwaIsActive
    ? targetCandidates(state, ability, true)
    : [];
  if (salwaTargets.length > 1) {
    controls.push(
      `<div class="selection-group" aria-label="Wybierz cel Salwy">${salwaTargets
        .map(({ uid, label }) =>
          selectionButton(
            'choose-salwa-target',
            label,
            uid,
            selection.salwaTargetUid === uid,
          ),
        )
        .join('')}</div>`,
    );
  }

  if (
    selection.row === 'close' &&
    selection.targetCardUid !== 'RESERVE' &&
    definition.row !== 'special' &&
    !definition.hero &&
    !definition.special &&
    !definition.traitor &&
    ability !== 'spy' &&
    ability !== 'hist_conde' &&
    state.sides.player.fireTokens > 0
  ) {
    controls.push(
      `<div class="selection-group">${selectionButton('toggle-fire', selection.spendFireBoost ? '🔥 Ogień: WŁ. (+2)' : '🔥 Ogień: WYŁ.', undefined, selection.spendFireBoost === true)}</div>`,
    );
  }

  if (definition.canReserve && !state.sides.player.reserve) {
    controls.push(
      `<div class="selection-group">${selectionButton('choose-reserve', '🕶️ Odwód → Walka Wręcz', 'close', selection.targetCardUid === 'RESERVE' && selection.row === 'close')}${selectionButton('choose-reserve', '🕶️ Odwód → Dystans', 'ranged', selection.targetCardUid === 'RESERVE' && selection.row === 'ranged')}</div>`,
    );
  }

  const needsMarketChoice = ability === 'hist_markietanka';
  const needsPortChoice = ability === 'hist_galeon' && state.terrainId === 'port';
  const needsSwap =
    ability === 'hist_cabinet_noir' &&
    state.sides.player.hand.length > 1 &&
    state.sides.player.deck.length > 0;
  const needsDiscard =
    ability === 'hist_galeon' &&
    selection.portChoice === 'exchange' &&
    state.sides.player.hand.length > 1 &&
    state.sides.player.deck.length > 0;
  const needsPosition =
    ability === 'hist_herreruelos' &&
    selection.targetCardUid !== undefined &&
    selection.targetCardUid !== 'RESERVE';
  const needsDecoyTarget =
    ability === 'decoy' &&
    effectTargets.length > 0 &&
    !selection.targetCardUid;
  const needsSalwaTarget =
    salwaTargets.length > 1 && selection.salwaTargetUid === undefined;
  const needsWhiteFlagTarget =
    ability === 'sp_white_flag' &&
    effectTargets.length > 0 &&
    (selection.targetCardUids?.length ?? 0) === 0;
  const needsCountermarchPositions =
    ability === 'hist_kontrmarsz' &&
    (selection.targetCardUids ?? []).some(
      (_, index) => selection.targetPositions?.[index] === undefined,
    );
  const canPlay =
    (!needsMarketChoice || selection.marketChoice !== undefined) &&
    (!needsPortChoice || selection.portChoice !== undefined) &&
    (!needsSwap || selection.swapHandCardUid !== undefined) &&
    (!needsDiscard || selection.discardCardUid !== undefined) &&
    !needsSalwaTarget &&
    !needsDecoyTarget &&
    !needsWhiteFlagTarget &&
    !needsCountermarchPositions &&
    (!needsPosition || selection.targetPosition !== undefined);
  controls.push(
    `<div class="selection-group">${selectionButton('play-selected', 'Zagraj', undefined, false, !canPlay)}</div>`,
  );

  const previewMarkup = canPlay
    ? (() => {
        const preview = previewBattleAction(
          state,
          playCardAction(selectedCardUid, selection),
        );
        const formatDelta = (delta: number) =>
          delta > 0 ? `+${delta}` : `${delta}`;
        const events = preview.log
          .map(({ text }) => `<li>${escapeHtml(text)}</li>`)
          .join('');
        const logistics = definition.logistics ? (() => {
          const gain = (definition.powderOnPlay ?? 0) + (definition.id === 'hist_pl_wozy_amunicyjne' && state.terrainId === 'plain' ? 1 : 0);
          const after = Math.min(3, state.sides.player.powder + gain);
          const lines = [`+${gain} Proch, będziesz mieć ${after}/3`, ...(state.sides.player.powder + gain > 3 ? ['Uwaga: nadwyżka Prochu przepadnie'] : [])];
          if (definition.id === 'hist_pl_wozy_amunicyjne') lines.push(state.terrainId === 'plain' ? 'Równina: +2 Prochu' : 'Na Równinie +2 Prochu');
          if (definition.id === 'hist_es_magazyn_antwerpia') lines.push('Morale Oblężenia -1');
          if ((definition.fireOnPlay ?? 0) > 0) lines.push(`+1 Ogień, będziesz mieć ${Math.min(3, state.sides.player.fireTokens + 1)}/3`);
          const targets = state.sides.player.board.siege;
          const affected = targets.map((target) => {
            const result = previewBattleAction(state, { type: 'DEAL_DAMAGE', actor: 'player', target: 'player', row: 'siege', cardUid: target.uid, amount: definition.explosionDamage ?? 0, fromExplosion: true });
            return `${cardDefinition(target).name} ${scoreBattleCard(state, 'player', 'siege', target)} → ${scoreBattleCard(result.state, 'player', 'siege', target)}`;
          });
          lines.push(`Wybuch po zniszczeniu obrażeniami: ${definition.explosionDamage} obrażeń Twoim jednostkom w tym rzędzie${affected.length ? ` (${affected.join(', ')})` : ''}`);
          return lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('');
        })() : '';
        return `<div class="action-preview" aria-label="Podgląd wyniku"><strong>Podgląd wyniku</strong><span>Gracz ${formatDelta(preview.scores.delta.player)} • AI ${formatDelta(preview.scores.delta.ai)}</span>${events || logistics ? `<ul>${events}${logistics}</ul>` : ''}</div>`;
      })()
    : '';

  return `<div class="selection-panel" aria-label="Opcje zagrania"><strong>${escapeHtml(definition.name)}</strong>${controls.join('')}${previewMarkup}</div>`;
}

function animateArtilleryShot(root: HTMLElement, sourceUid: string, targetUid: string): void {
  const source = root.querySelector<HTMLElement>(`.board-card[data-card-uid="${CSS.escape(sourceUid)}"]`);
  const target = root.querySelector<HTMLElement>(`.board-card[data-card-uid="${CSS.escape(targetUid)}"]`);
  if (!source || !target) return;
  const from = source.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  const rootBounds = root.getBoundingClientRect();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (!reduced) {
    const impact = document.createElement('span');
    impact.className = 'artillery-impact-puff';
    impact.style.left = `${to.left + to.width / 2 - rootBounds.left}px`;
    impact.style.top = `${to.top + to.height / 2 - rootBounds.top}px`;
    window.setTimeout(() => {
      root.append(impact);
      window.setTimeout(() => impact.remove(), 500);
    }, 680);
  }

  if (!reduced) {
    const projectile = document.createElement('span');
    projectile.className = 'artillery-projectile';
    projectile.style.left = `${from.left + from.width * .72 - rootBounds.left}px`;
    projectile.style.top = `${from.top + from.height * .42 - rootBounds.top}px`;
    const deltaX = to.left + to.width / 2 - from.left - from.width * .72;
    const deltaY = to.top + to.height / 2 - from.top - from.height * .42;
    projectile.style.setProperty('--shot-x', `${deltaX}px`);
    projectile.style.setProperty('--shot-y', `${deltaY}px`);
    projectile.style.setProperty('--shot-mid-x', `${deltaX / 2}px`);
    projectile.style.setProperty('--shot-mid-y', `${deltaY / 2 - 72}px`);
    projectile.style.setProperty('--shot-angle', `${Math.atan2(deltaY, deltaX)}rad`);
    window.setTimeout(() => {
      root.append(projectile);
      window.setTimeout(() => projectile.remove(), 800);
    }, 0);
  }
  window.setTimeout(() => {
    const currentSource = root.querySelector<HTMLElement>(`.board-card[data-card-uid="${CSS.escape(sourceUid)}"]`);
    const currentTarget = root.querySelector<HTMLElement>(`.board-card[data-card-uid="${CSS.escape(targetUid)}"]`);
    currentSource?.classList.add('artillery-recoil', 'artillery-smoke');
    if (reduced) currentTarget?.classList.add('artillery-hit');
    window.setTimeout(() => { currentSource?.classList.remove('artillery-recoil', 'artillery-smoke'); currentTarget?.classList.remove('artillery-hit'); }, reduced ? 500 : 1100);
  }, 50);
}

function animateLogisticsExplosion(
  root: HTMLElement,
  event: Extract<BattleEvent, { type: 'logistics-exploded' }>,
  sourceRect: DOMRect,
  targetRects: Map<string, DOMRect>,
  sourceSnapshot: HTMLElement | null,
  delay = 0,
): void {
  const start = () => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const overlay = document.createElement('div');
    overlay.className = 'logistics-explosion-overlay';
    if (sourceSnapshot) {
      sourceSnapshot.classList.add('logistics-explosion-card');
      sourceSnapshot.style.left = `${sourceRect.left}px`;
      sourceSnapshot.style.top = `${sourceRect.top}px`;
      sourceSnapshot.style.width = `${sourceRect.width}px`;
      sourceSnapshot.style.height = `${sourceRect.height}px`;
      overlay.append(sourceSnapshot);
    }
    if (!reduced) {
      const flash = document.createElement('span');
      flash.className = 'logistics-explosion-flash';
      flash.style.left = `${sourceRect.left + sourceRect.width / 2}px`;
      flash.style.top = `${sourceRect.top + sourceRect.height / 2}px`;
      overlay.append(flash);
      const ring = document.createElement('span');
      ring.className = 'logistics-explosion-ring';
      ring.style.left = `${sourceRect.left + sourceRect.width / 2}px`;
      ring.style.top = `${sourceRect.top + sourceRect.height / 2}px`;
      ring.style.setProperty('--ring-width', `${Math.max(sourceRect.width * 4, 120)}px`);
      ring.style.setProperty('--ring-height', `${Math.max(sourceRect.height * 1.8, 84)}px`);
      overlay.append(ring);
      for (let index = 0; index < 12; index += 1) {
        const spark = document.createElement('i');
        const angle = (Math.PI * 2 * index) / 12;
        const distance = 40 + (index % 4) * 10;
        spark.className = 'logistics-explosion-spark';
        spark.style.left = `${sourceRect.left + sourceRect.width / 2}px`;
        spark.style.top = `${sourceRect.top + sourceRect.height / 2}px`;
        spark.style.setProperty('--spark-x', `${Math.cos(angle) * distance}px`);
        spark.style.setProperty('--spark-y', `${Math.sin(angle) * distance}px`);
        overlay.append(spark);
      }
      const smoke = document.createElement('span');
      smoke.className = 'logistics-explosion-smoke';
      smoke.style.left = `${sourceRect.left + sourceRect.width / 2}px`;
      smoke.style.top = `${sourceRect.top + sourceRect.height / 2}px`;
      smoke.style.setProperty('--smoke-width', `${sourceRect.width * 1.5}px`);
      smoke.style.setProperty('--smoke-height', `${sourceRect.height * 1.5}px`);
      overlay.append(smoke);
    }
    for (const uid of event.targets) {
      const rect = targetRects.get(uid);
      const card = root.querySelector<HTMLElement>(`.board-card[data-card-uid="${CSS.escape(uid)}"]`);
      card?.classList.add('logistics-explosion-hit');
      if (!rect) continue;
      const damage = document.createElement('strong');
      damage.className = 'logistics-explosion-damage';
      damage.textContent = `-${event.damage}`;
      damage.style.left = `${rect.left + rect.width / 2}px`;
      damage.style.top = `${rect.top + rect.height / 2}px`;
      overlay.append(damage);
    }
    if (event.fireReset) {
      root.querySelectorAll('.fire-token.loaded').forEach((token) => token.classList.add('fire-going-out'));
    }
    root.append(overlay);
    window.setTimeout(() => {
      overlay.remove();
      root.querySelectorAll('.logistics-explosion-hit,.fire-going-out').forEach((element) => element.classList.remove('logistics-explosion-hit', 'fire-going-out'));
    }, reduced ? 500 : 900);
  };
  if (delay > 0) window.setTimeout(start, delay);
  else start();
}

export function renderBattleScreen(
  state: BattleState,
  selectedCardUid: string | null = null,
  errorMessage = '',
  selection: PlaySelection | null = null,
  logEntries: readonly BattleLogEntry[] = [],
  exitLabel = 'Powrót do Menu Głównego',
  boardId = state.sides.player.factionId,
  battleContext = '',
  confirmation: BattleConfirmation | null = null,
  mulliganSelected: ReadonlySet<string> = new Set(),
): string {
  const terrain = terrainDefinitions.get(state.terrainId);
  if (!terrain) throw new RangeError(`Unknown terrain: ${state.terrainId}`);
  const playerHand = state.sides.player.hand
    .map((instance) =>
      cardMarkup(state, 'player', null, instance, selectedCardUid),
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
        : state.phase === 'MATCH_END'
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
  const roundResultMarkup =
    roundResult && (state.phase === 'ROUND_END' || state.phase === 'MATCH_END')
      ? `<div class="round-result" role="status"><strong>${escapeHtml(roundResultTitle)}</strong>${roundScoreMarkup}${state.phase === 'MATCH_END' ? `<span>${state.sides.player.gems > 0 && state.sides.ai.gems <= 0 ? 'Twoja chorągiew łopocze nad pobojowiskiem!' : state.sides.ai.gems > 0 && state.sides.player.gems <= 0 ? 'Tym razem wróg okazał się sprytniejszy.' : 'Obie armie wykrwawiły się do ostatniego żołnierza.'}</span>` : ''}</div>`
      : '';
  const battleLog = logEntries
    .slice(-20)
    .reverse()
    .map(({ text }) => `<li>${escapeHtml(text)}</li>`)
    .join('');
  const battleLogMarkup = `<details class="battle-log"><summary>📜 Dziennik bitwy (${logEntries.length})</summary><ol aria-live="polite">${battleLog || '<li>Brak zdarzeń.</li>'}</ol></details>`;
  const boardArtwork = getGraphicUrl(boardArtworkByFaction[boardId] ?? 'bg_table');
  const musicEnabled = isMusicEnabled();
  const phaseLabel: Record<BattleState['phase'], string> = {
    MULLIGAN: 'Wymiana kart',
    PLAYER_TURN: 'Twoja tura',
    AI_TURN: 'Tura przeciwnika',
    ROUND_PENDING: 'Rozstrzygnięcie rundy',
    ROUND_END: 'Wynik rundy',
    MATCH_END: 'Koniec bitwy',
  };

  const artilleryTargetSourceUid = selection?.artillerySourceUid;
  const artillerySource = artilleryTargetSourceUid ? state.sides.player.board.siege.find((card) => card.uid === artilleryTargetSourceUid) : undefined;
  const artilleryDefinition = artillerySource ? cardDefinition(artillerySource) : undefined;
  const artilleryTargetBar = artilleryDefinition ? `<div class="artillery-target-bar" role="status"><strong>Wybierz cel</strong>${artilleryDefinition.id === 'hist_os_wielka_bombarda' ? '<span>Po strzale morale własnego Oblężenia −1</span>' : ''}<button type="button" data-action="cancel-artillery">Anuluj</button></div>` : '';
  return `<section id="gameScreen" class="screen active board-theme-${escapeHtml(boardId)}" data-board-theme="${escapeHtml(boardId)}"${battleContext ? ` data-battle-context="${escapeHtml(battleContext)}"` : ''} style="--board-art: url('${escapeHtml(boardArtwork)}')">
    <div class="ui-error" role="alert"${errorMessage ? '' : ' hidden'}>${escapeHtml(errorMessage)}</div>
    <div class="music-status" role="status" aria-live="polite"></div>
    <header class="top-hud">
      ${sideHeaderMarkup(state, 'ai')}
      <div class="hud-controls"><span class="round-badge" id="roundBadge">R${state.round}</span><button type="button" class="music-toggle" data-action="music-toggle" aria-label="${musicEnabled ? 'Wycisz muzykę' : 'Włącz muzykę'}" aria-pressed="${musicEnabled}" title="${musicEnabled ? 'Wycisz muzykę' : 'Włącz muzykę'}">${musicEnabled ? '♫' : '🔇'}</button><span class="phase-label" data-phase="${state.phase}">${phaseLabel[state.phase]}</span></div>
    </header>
    <main class="battlefield${artilleryDefinition ? ' artillery-aiming' : ''}">
      ${artilleryTargetBar}
      <div class="board-half" id="enemyHalf">${laneMarkup(state, 'ai', 'siege', artilleryTargetSourceUid)}${laneMarkup(state, 'ai', 'ranged', artilleryTargetSourceUid)}${laneMarkup(state, 'ai', 'close', artilleryTargetSourceUid)}</div>
      <div class="center-strip"><span class="ticker-text">${battleContext ? `⚔️ ${escapeHtml(battleContext)}` : `📜 Runda ${state.round}`}</span><span class="weather-pills" id="weatherPills">${weather}</span></div>
      <div class="board-half" id="playerHalf">${laneMarkup(state, 'player', 'close')}${laneMarkup(state, 'player', 'ranged')}${laneMarkup(state, 'player', 'siege')}</div>
      ${weatherEffectMarkup}
    </main>
    <footer class="player-console">
      <div class="player-bar">
        ${sideHeaderMarkup(state, 'player')}
        <div class="player-actions">${roundAction}${canUseLeader(state, 'player') ? '<button type="button" class="action-pill" data-action="use-leader">👑 Użyj Dowódcy</button>' : ''}<button type="button" class="action-pill pass-btn" id="passBtn" data-action="pass" ${state.activePlayer !== 'player' || state.sides.player.passed ? 'disabled' : ''}>${state.sides.player.passed ? '✓ Pas' : '🏳️ Pasuj'}</button></div>
      </div>
      ${mulliganMarkup(state, mulliganSelected)}
      ${orderSelectionMarkup(state)}
      ${confirmationMarkup(confirmation)}
      ${maneuverPanelMarkup(state)}
      ${roundResultMarkup}
      <div class="tactical-res-bar">
        <span class="res-pill terrain-pill" id="hudTerrainPill" title="${escapeHtml(terrain.desc)}">${escapeHtml(terrain.icon)} ${escapeHtml(terrain.name)}</span>
        <span class="res-pill" id="hudFireBtn">🔥 Ogień: ${state.sides.player.fireTokens}/3</span>
        <span class="res-pill powder-hud" id="hudPowderPill" aria-label="Proch ${state.sides.player.powder} z 3"><span>${[0,1,2].map((i) => `<i class="powder-barrel${i < state.sides.player.powder ? ' full' : ''}">▰</i>`).join('')}</span> Proch: ${state.sides.player.powder}/3</span>
        ${playerReserve}${enemyReserve}
      </div>
      ${playSelectionMarkup(state, selectedCardUid, selection)}
      ${battleLogMarkup}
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

export type BattleScreenActionOutcome = BattleState | BattleActionResult;

export function mountBattleScreen(
  root: HTMLElement,
  initialState: BattleState,
  onAction: (action: BattleAction) => BattleScreenActionOutcome,
  onExit?: (state: BattleState) => void,
  exitLabel = 'Powrót do Menu Głównego',
  boardId = initialState.sides.player.factionId,
  battleContext = '',
): BattleScreenController {
  let state = initialState;
  let selectedCardUid: string | null = null;
  let selection: PlaySelection | null = null;
  let confirmation: BattleConfirmation | null = null;
  let errorMessage = '';
  let logEntries: BattleLogEntry[] = [];
  const mulliganSelected = new Set<string>();
  let renderedBoardCardUids: Set<string> | null = null;

  const render = () => {
    root.innerHTML = renderBattleScreen(
      state,
      selectedCardUid,
      errorMessage,
      selection,
      logEntries,
      exitLabel,
      boardId,
      battleContext,
      confirmation,
      mulliganSelected,
    );
    const boardCards =
      root.querySelectorAll<HTMLElement>('.board-card[data-card-uid]');
    const nextBoardCardUids = new Set<string>();
    boardCards.forEach((card) => {
      const cardUid = card.dataset.cardUid;
      if (!cardUid) return;
      nextBoardCardUids.add(cardUid);
      if (renderedBoardCardUids && !renderedBoardCardUids.has(cardUid)) {
        card.classList.add('just-landed');
      }
    });
    renderedBoardCardUids = nextBoardCardUids;
  };
  const dispatch = (action: BattleAction) => {
    const explosionVisuals: Array<{
      event: Extract<BattleEvent, { type: 'logistics-exploded' }>;
      sourceRect: DOMRect;
      targetRects: Map<string, DOMRect>;
      sourceSnapshot: HTMLElement | null;
    }> = [];
    try {
      const outcome = onAction(action);
      if ('state' in outcome && 'events' in outcome) {
        for (const event of outcome.events) {
          if (event.type !== 'logistics-exploded') continue;
          const source = root.querySelector<HTMLElement>(`.board-card[data-card-uid="${CSS.escape(event.cardUid)}"]`);
          const sourceRect = source?.getBoundingClientRect() ?? new DOMRect(innerWidth / 2, innerHeight / 2, 60, 80);
          const targetRects = new Map<string, DOMRect>();
          for (const uid of event.targets) {
            const target = root.querySelector<HTMLElement>(`.board-card[data-card-uid="${CSS.escape(uid)}"]`);
            if (target) targetRects.set(uid, target.getBoundingClientRect());
          }
          explosionVisuals.push({ event, sourceRect, targetRects, sourceSnapshot: source?.cloneNode(true) as HTMLElement | null });
        }
        state = outcome.state;
        logEntries = [
          ...logEntries,
          ...battleEventsToLog(outcome.events, outcome.state),
        ];
      } else {
        state = outcome;
      }
      selectedCardUid = null;
      selection = null;
      confirmation = null;
      errorMessage = '';
    } catch (error) {
      if (!(error instanceof BattleActionError || error instanceof RangeError)) {
        throw error;
      }
      errorMessage = error.message;
    }
    render();
    for (const visual of explosionVisuals) {
      animateLogisticsExplosion(root, visual.event, visual.sourceRect, visual.targetRects, visual.sourceSnapshot, action.type === 'FIRE_ARTILLERY' ? 480 : 0);
    }
  };
  const handleClick = (event: MouseEvent) => {
    if (!(event.target instanceof Element)) return;
    const control = event.target.closest<HTMLElement>('[data-action]');
    if (!control || !root.contains(control)) return;

    switch (control.dataset.action) {
      case 'toggle-mulligan-card': {
        const uid = control.dataset.cardUid;
        if (!uid || state.phase !== 'MULLIGAN') return;
        if (mulliganSelected.has(uid)) mulliganSelected.delete(uid);
        else if (mulliganSelected.size < getMulliganLimit(state)) mulliganSelected.add(uid);
        render();
        return;
      }
      case 'finish-mulligan':
        dispatch({
          type: 'FINISH_MULLIGAN',
          actor: 'player',
          swapHandCardUids: [...mulliganSelected],
        });
        mulliganSelected.clear();
        return;
      case 'use-leader':
        if (canUseLeader(state, 'player')) {
          confirmation = { type: 'leader' };
          render();
        }
        return;
      case 'choose-order':
        if (
          control.dataset.value === 'natarcie' ||
          control.dataset.value === 'salwa' ||
          control.dataset.value === 'manewr'
        ) {
          confirmation = {
            type: 'order',
            order: control.dataset.value,
          };
          render();
        }
        return;
      case 'confirm-selection': {
        const confirmed = confirmation;
        if (!confirmed) return;
        confirmation = null;
        dispatch(
          confirmed.type === 'leader'
            ? { type: 'USE_LEADER', actor: 'player' }
            : {
                type: 'CHOOSE_ORDER',
                actor: 'player',
                order: confirmed.order,
              },
        );
        return;
      }
      case 'cancel-selection':
        confirmation = null;
        render();
        return;
      case 'maneuver-move':
        if (
          control.dataset.cardUid &&
          isBattleRow(control.dataset.toRow)
        ) {
          dispatch({
            type: 'USE_MANEUVER',
            actor: 'player',
            operation: {
              type: 'move',
              cardUid: control.dataset.cardUid,
              toRow: control.dataset.toRow,
            },
          });
        }
        return;
      case 'maneuver-exchange':
        if (control.dataset.cardUid && control.dataset.deckCardUid) {
          dispatch({
            type: 'USE_MANEUVER',
            actor: 'player',
            operation: {
              type: 'exchange',
              handCardUid: control.dataset.cardUid,
              deckCardUid: control.dataset.deckCardUid,
            },
          });
        }
        return;
      case 'fire-artillery':
        if (control.dataset.cardUid) { selection = { row: 'siege', artillerySourceUid: control.dataset.cardUid }; render(); }
        return;
      case 'cancel-artillery':
        selection = null; render(); return;
      case 'choose-artillery-target':
        if (selection?.artillerySourceUid && control.dataset.cardUid && isBattleRow(control.dataset.row)) {
          animateArtilleryShot(root, selection.artillerySourceUid, control.dataset.cardUid);
          const sourceCardUid = selection.artillerySourceUid;
          selection = null;
          dispatch({ type: 'FIRE_ARTILLERY', actor: 'player', sourceCardUid, target: 'ai', row: control.dataset.row, cardUid: control.dataset.cardUid });
        }
        return;
      case 'select-card':
        if (
          state.phase !== 'PLAYER_TURN' ||
          state.activePlayer !== 'player' ||
          state.sides.player.passed
        ) {
          return;
        }
        if (control.dataset.cardUid === selectedCardUid) {
          selectedCardUid = null;
          selection = null;
          errorMessage = '';
          render();
          return;
        }
        selectedCardUid = control.dataset.cardUid ?? null;
        if (selectedCardUid) {
          const instance = state.sides.player.hand.find(
            (card) => card.uid === selectedCardUid,
          );
          if (!instance) return;
          const definition = cardDefinition(instance);
          selection = {
            row: cardRows(definition)[0],
          };
        } else {
          selection = null;
        }
        errorMessage = '';
        render();
        return;
      case 'choose-row':
        if (selection && isBattleRow(control.dataset.value)) {
          selection = {
            ...selection,
            row: control.dataset.value,
            spendFireBoost:
              control.dataset.value === 'close'
                ? selection.spendFireBoost
                : false,
          };
          render();
        }
        return;
      case 'choose-target':
        if (selection && control.dataset.value) {
          const selectedInstance = state.sides.player.hand.find(
            (instance) => instance.uid === selectedCardUid,
          );
          const ability = selectedInstance
            ? cardDefinition(selectedInstance).ability
            : '';
          if (
            ability === 'sp_white_flag' ||
            ability === 'hist_kontrmarsz'
          ) {
            const selectedTargets = selection.targetCardUids ?? [];
            const alreadySelected = selectedTargets.includes(
              control.dataset.value,
            );
            const updatedTargets = alreadySelected
              ? selectedTargets.filter((uid) => uid !== control.dataset.value)
              : selectedTargets.length < 2
                ? [...selectedTargets, control.dataset.value]
                : selectedTargets;
            selection = {
              ...selection,
              targetCardUids: updatedTargets,
              ...(updatedTargets !== selectedTargets
                ? { targetPositions: [] }
                : {}),
            };
          } else {
            selection = {
              ...selection,
              targetCardUid: control.dataset.value,
              targetPosition: undefined,
            };
          }
          render();
        }
        return;
      case 'choose-position':
        if (selection && control.dataset.value !== undefined) {
          selection = {
            ...selection,
            targetPosition: Number(control.dataset.value),
          };
          render();
        }
        return;
      case 'choose-countermarch-position':
        if (
          selection &&
          control.dataset.index !== undefined &&
          control.dataset.value !== undefined
        ) {
          const positions = [...(selection.targetPositions ?? [])];
          positions[Number(control.dataset.index)] = Number(control.dataset.value);
          selection = { ...selection, targetPositions: positions };
          render();
        }
        return;
      case 'choose-market':
        if (
          selection &&
          (control.dataset.value === 'powder' ||
            control.dataset.value === 'scout')
        ) {
          selection = {
            ...selection,
            marketChoice: control.dataset.value,
          };
          render();
        }
        return;
      case 'choose-port':
        if (
          selection &&
          (control.dataset.value === 'powder' ||
            control.dataset.value === 'exchange' ||
            control.dataset.value === 'skip')
        ) {
          selection = {
            ...selection,
            portChoice: control.dataset.value,
            discardCardUid: undefined,
          };
          render();
        }
        return;
      case 'choose-discard':
        if (selection && control.dataset.value) {
          selection = {
            ...selection,
            discardCardUid: control.dataset.value,
          };
          render();
        }
        return;
      case 'choose-swap':
        if (selection && control.dataset.value) {
          selection = {
            ...selection,
            swapHandCardUid: control.dataset.value,
          };
          render();
        }
        return;
      case 'choose-salwa-target':
        if (selection && control.dataset.value) {
          selection = {
            ...selection,
            salwaTargetUid: control.dataset.value,
          };
          render();
        }
        return;
      case 'toggle-fire':
        if (selection) {
          selection = {
            ...selection,
            spendFireBoost: !selection.spendFireBoost,
          };
          render();
        }
        return;
      case 'choose-reserve':
        if (
          selection &&
          (control.dataset.value === 'close' ||
            control.dataset.value === 'ranged')
        ) {
          selection = {
            ...selection,
            row: control.dataset.value,
            targetCardUid: 'RESERVE',
            spendFireBoost: false,
          };
          render();
        }
        return;
      case 'play-selected': {
        if (!selectedCardUid || !selection) return;
        dispatch(playCardAction(selectedCardUid, selection));
        return;
      }
      case 'play-row': {
        const row = control.dataset.row;
        const selectedCard = state.sides.player.hand.find(
          (instance) => instance.uid === selectedCardUid,
        );
        if (
          control.dataset.side === 'player' &&
          selection &&
          selectedCard &&
          isBattleRow(row) &&
          cardRows(cardDefinition(selectedCard)).includes(row)
        ) {
          selection = {
            ...selection,
            row,
            spendFireBoost: row === 'close' ? selection.spendFireBoost : false,
          };
          render();
        }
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
        });
        return;
      case 'return-menu':
        if (state.phase === 'MATCH_END') onExit?.(state);
        return;
    }
  };

  const handleDragStart = (event: DragEvent) => {
    if (!(event.target instanceof Element)) return;
    const card = event.target.closest<HTMLElement>(
      '.hand-card[draggable="true"][data-card-uid]',
    );
    if (!card || !root.contains(card)) return;
    const cardUid = card.dataset.cardUid;
    if (!cardUid || !event.dataTransfer) return;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', cardUid);
    card.classList.add('is-dragging');
  };
  const handleDragEnd = (event: DragEvent) => {
    if (event.target instanceof Element) {
      event.target
        .closest('.hand-card')
        ?.classList.remove('is-dragging');
    }
    root
      .querySelectorAll('.player-lane.drop-target')
      .forEach((lane) => lane.classList.remove('drop-target'));
  };
  const handleDragOver = (event: DragEvent) => {
    if (!(event.target instanceof Element)) return;
    const lane = event.target.closest<HTMLElement>('.player-lane[data-row]');
    if (!lane || !root.contains(lane)) return;
    event.preventDefault();
    lane.classList.add('drop-target');
  };
  const handleDragLeave = (event: DragEvent) => {
    if (!(event.target instanceof Element)) return;
    const lane = event.target.closest<HTMLElement>('.player-lane');
    if (!lane || !(event.relatedTarget instanceof Node)) return;
    if (!lane.contains(event.relatedTarget)) lane.classList.remove('drop-target');
  };
  const handleDrop = (event: DragEvent) => {
    if (!(event.target instanceof Element)) return;
    const lane = event.target.closest<HTMLElement>('.player-lane[data-row]');
    if (!lane || !root.contains(lane)) return;
    event.preventDefault();
    lane.classList.remove('drop-target');
    const cardUid = event.dataTransfer?.getData('text/plain');
    const row = lane.dataset.row;
    if (!cardUid || !isBattleRow(row)) return;

    const card = state.sides.player.hand.find(
      (instance) => instance.uid === cardUid,
    );
    if (
      !card ||
      state.phase !== 'PLAYER_TURN' ||
      state.activePlayer !== 'player' ||
      state.sides.player.passed
    ) {
      return;
    }
    const definition = cardDefinition(card);
    if (!cardRows(definition).includes(row)) {
      errorMessage = 'Ta karta nie może być zagrana w wybranym rzędzie.';
      render();
      return;
    }

    const dropSelection = { row };
    selectedCardUid = cardUid;
    selection = dropSelection;
    errorMessage = '';
    render();
    const playButton =
      root.querySelector<HTMLButtonElement>('[data-action="play-selected"]');
    if (playButton && !playButton.disabled) {
      dispatch(playCardAction(cardUid, dropSelection));
    }
  };

  const handleImageError = (event: Event): void => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || !image.hasAttribute('data-card-art')) return;
    image.hidden = true;
    const placeholder = image.parentElement?.querySelector<HTMLElement>('.card-art-placeholder');
    if (placeholder) placeholder.hidden = false;
  };

  root.addEventListener('error', handleImageError, true);
  root.addEventListener('click', handleClick);
  root.addEventListener('dragstart', handleDragStart);
  root.addEventListener('dragend', handleDragEnd);
  root.addEventListener('dragover', handleDragOver);
  root.addEventListener('dragleave', handleDragLeave);
  root.addEventListener('drop', handleDrop);
  render();

  return {
    update(nextState) {
      state = nextState;
      selectedCardUid = null;
      selection = null;
      errorMessage = '';
      render();
    },
    destroy() {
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
