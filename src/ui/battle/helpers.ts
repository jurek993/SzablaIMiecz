import { CARD_DEFINITIONS } from '../../content/cards';
import { FACTION_DEFINITIONS } from '../../content/factions';
import { TERRAIN_DEFINITIONS } from '../../content/terrains';
import {
  BattleActionError,
  type BattleAction,
  type BattleOrder,
  type BattleRow,
  type CardInstance,
  type PlayerId,
} from '../../game/battle';
import type {
  ArtilleryBlockReason,
  BattlePlaySelection,
  RowInsertionPosition,
} from '../../game/battle-queries';
import type { BattleView } from '../../game/battle-view';
import { getOptionalGraphicUrl } from '../artwork';

export const rows: readonly {
  id: BattleRow;
  icon: string;
  name: string;
}[] = [
  { id: 'siege', icon: '💣', name: 'Oblężenie' },
  { id: 'ranged', icon: '🏹', name: 'Dystans' },
  { id: 'close', icon: '⚔️', name: 'Walka Wręcz' },
];
export const cardDefinitions = new Map(
  CARD_DEFINITIONS.map((definition) => [definition.id, definition]),
);
export const factionDefinitions = new Map(
  FACTION_DEFINITIONS.map((definition) => [definition.id, definition]),
);
export const terrainDefinitions = new Map(
  TERRAIN_DEFINITIONS.map((definition) => [definition.id, definition]),
);
export const boardArtworkByFaction: Readonly<Record<string, string>> = {
  poland: 'bg_board_poland',
  france: 'bg_board_france',
  spain: 'bg_board_spain',
  ottoman: 'bg_board_ottoman',
  barbarian: 'bg_table',
};
export const leaderPortraitById: Readonly<Record<string, string>> = {
  pl_l1: 'pl_jan_iii_sobieski',
  pl_l2: 'pl_jan_iii_sobieski',
  fr_l1: 'fr_richelieu',
  fr_l2: 'fr_ludwik_xiii',
  es_l1: 'es_filip_iv',
  es_l2: 'hist_es_alba',
  os_l1: 'os_sultan_murad_iv',
  os_l2: 'os_abaza_mehmed_pasza',
};

export function getLeaderPortraitUrl(
  leaderId: string,
  factionHeroArt: string,
): string | undefined {
  return (
    getOptionalGraphicUrl(leaderPortraitById[leaderId] ?? leaderId) ??
    getOptionalGraphicUrl(factionHeroArt)
  );
}

export const fireFlameSvg = `<svg class="hud-fire-icon" viewBox="0 0 20 24" aria-hidden="true"><path d="M10.8 1.5c.3 3.4-1.6 5.4-3.2 7.2-1.8 2-3.6 4.1-3.6 7.1 0 3.7 2.8 6.7 6.3 6.7 3.7 0 6.7-3 6.7-6.8 0-3.3-1.9-5.8-3.5-8.1-.5 1.8-1.4 2.8-2.3 3.2.8-2.4 1.3-5.8-.4-9.3z" fill="currentColor"/><path d="M10.2 12.2c.2 1.8-.9 2.9-1.7 3.9-.6.8-1 1.6-1 2.5 0 1.6 1.2 2.8 2.8 2.8 1.6 0 2.9-1.3 2.9-2.9 0-1.9-1.2-3.4-3-6.3z" fill="#fff3c4"/></svg>`;
export function escapeHtml(value: string | number): string {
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

export function cardDefinition(instance: CardInstance) {
  const definition = cardDefinitions.get(instance.definitionId);
  if (!definition) {
    throw new RangeError(`Unknown card definition: ${instance.definitionId}`);
  }
  return definition;
}

export function factionDetails(state: BattleView, player: PlayerId) {
  const side = state.sides[player];
  const faction = factionDefinitions.get(side.factionId);
  if (!faction) throw new RangeError(`Unknown faction: ${side.factionId}`);
  const leader = faction.leaders.find(({ id }) => id === side.leaderId);
  if (!leader) throw new RangeError(`Unknown commander: ${side.leaderId}`);
  return { faction, leader };
}


export interface PlaySelection extends BattlePlaySelection {
  targetCardUids?: string[];
  targetPositions?: number[];
  artillerySourceUid?: string;
}

export type BattleConfirmation =
  | { type: 'leader' }
  | { type: 'order'; order: BattleOrder }
  | { type: 'exit-menu' };

export interface BribeSelection {
  targetCardUid: string;
  targetRow: BattleRow;
  discardCardUid?: string;
}

export function playCardAction(
  cardUid: string,
  selection: PlaySelection,
): BattleAction {
  return {
    type: 'PLAY_CARD',
    actor: 'player',
    cardUid,
    row: selection.row,
    ...(selection.playAsBluff ? { playAsBluff: true } : {}),
    ...(selection.targetCardUid
      ? { targetCardUid: selection.targetCardUid }
      : {}),
    ...(selection.targetCardUids
      ? { targetCardUids: [...selection.targetCardUids] }
      : {}),
    ...(selection.volleyMode ? { volleyMode: selection.volleyMode } : {}),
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
      ? { portChoice: selection.portChoice }
      : {}),
    ...(selection.spendFireBoost ? { spendFireBoost: true } : {}),
  };
}

export function isBattleRow(value: string | undefined): value is BattleRow {
  return value === 'close' || value === 'ranged' || value === 'siege';
}

export function rowName(row: BattleRow): string {
  return rows.find((item) => item.id === row)?.name ?? row;
}

export function artilleryButtonTitle(reason: ArtilleryBlockReason | null): string {
  switch (reason) {
    case 'not-active-turn':
      return 'Nie Twoja tura';
    case 'passed':
      return 'Po pasie niedostępny';
    case 'no-charges':
      return 'Brak ładunków';
    case 'insufficient-powder':
      return 'Za mało Prochu';
    case 'already-fired':
      return 'Strzał oddany w tej rundzie';
    case 'no-target':
      return 'Brak celu';
    case 'invalid-source':
      return 'Niedostępny';
    case null:
      return 'Wybierz cel';
  }
}

export function formatInsertionPositionLabel(position: RowInsertionPosition): string {
  if (
    !position.leftNeighborDefinition &&
    !position.rightNeighborDefinition
  ) {
    return 'Jedyna karta';
  }
  if (!position.leftNeighborDefinition && position.rightNeighborDefinition) {
    return `Początek — przed ${position.rightNeighborDefinition.name}`;
  }
  if (position.leftNeighborDefinition && !position.rightNeighborDefinition) {
    return `Koniec — za ${position.leftNeighborDefinition.name}`;
  }
  return `Między ${position.leftNeighborDefinition?.name ?? ''} i ${position.rightNeighborDefinition?.name ?? ''}`;
}

export function selectionButton(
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

export const orderDescriptions: Record<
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


export function formatBattleActionError(error: unknown): string {
  if (error instanceof BattleActionError) {
    const polishByCode: Partial<Record<BattleActionError['code'], string>> = {
      INVALID_PHASE: 'Ta akcja nie jest teraz dostępna.',
      NOT_ACTIVE_PLAYER: 'Poczekaj na swoją turę.',
      ALREADY_PASSED: 'Już spasowałeś w tej rundzie.',
      CARD_NOT_IN_HAND: 'Wybrana karta nie znajduje się na ręce.',
      CARD_EFFECT_REQUIRED: 'Wybierz wymagany cel efektu karty.',
      INVALID_ROW: 'Ta karta nie może zostać zagrana w tym rzędzie.',
      INVALID_MORALE_DELTA: 'Nieprawidłowa zmiana morale.',
      CARD_NOT_ON_BOARD: 'Wybrana karta nie znajduje się na planszy.',
      INVALID_DAMAGE_AMOUNT: 'Nieprawidłowa wartość obrażeń.',
      INVALID_FIRE_SPEND: 'Nie można wydać Ognia dla tej karty.',
      INVALID_POWDER_SOURCE: 'Ta jednostka nie może strzelać artylerią.',
      INSUFFICIENT_POWDER: 'Za mało Prochu na ten strzał.',
      INVALID_POWDER_TARGET: 'Nieprawidłowy cel ostrzału artylerii.',
      ORDER_ALREADY_USED: 'Ten rozkaz został już wykorzystany w tej bitwie.',
      ORDER_ALREADY_SELECTED: 'Rozkaz na tę rundę został już wybrany.',
      ORDER_SELECTION_CLOSED: 'Wybór rozkazu jest już zamknięty w tej rundzie.',
      INVALID_ORDER_TARGET: 'Salwa wymaga wskazania celu przeciwnika.',
      ORDER_NOT_AVAILABLE: 'Ta akcja nie jest już dostępna w tej rundzie.',
      LEADER_NOT_AVAILABLE: 'Zdolność Dowódcy jest niedostępna.',
      INVALID_MANEUVER: 'Nieprawidłowy manewr.',
      CARD_NOT_IN_DECK: 'Wybrana karta nie znajduje się w talii.',
      FORTIFICATION_ALREADY_ACTIVE: 'Umocnienie już stoi.',
      FORTIFICATION_ALREADY_DESTROYED: 'Umocnienie zniszczone w tej bitwie.',
      INVALID_RETALIATION_TARGET: 'Wybierz prawidłowy cel odwetu.',
      MERCENARY_FLED_THIS_ROUND: 'Ten najemnik uciekł w tej rundzie.',
      INVALID_BRIBE_TARGET: 'Nie można przekupić tej jednostki.',
      BRIBE_BLOCKED_BY_MORALE:
        'Dobrze prowadzeni najemnicy nie biorą łapówek.',
      HIDDEN_ORDER_ALREADY_ACTIVE: 'Zakryty rozkaz już czeka.',
      INVALID_HIDDEN_ORDER_TARGET: 'Nieprawidłowy cel ukrytego rozkazu.',
    };
    const hasPolish = /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/.test(error.message);
    if (hasPolish) return error.message;
    return polishByCode[error.code] ?? 'Nie można wykonać tej akcji.';
  }
  if (error instanceof RangeError) {
    return /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/.test(error.message)
      ? error.message
      : 'Nieprawidłowy wybór celu lub akcji.';
  }
  return 'Nie można wykonać tej akcji.';
}

export function getAutoRoundEndAction(
  state: BattleView,
): { action: BattleAction; delayMs: number } | null {
  if (
    state.pendingFortificationRetaliation !== null ||
    state.pendingHiddenOrderActivation !== null
  ) {
    return null;
  }
  if (state.phase === 'ROUND_PENDING') {
    return { action: { type: 'END_ROUND' }, delayMs: 220 };
  }
  if (state.phase === 'ROUND_END') {
    return { action: { type: 'START_NEXT_ROUND' }, delayMs: 1200 };
  }
  if (state.phase === 'PLAYER_TURN' || state.phase === 'AI_TURN') {
    const playerEmpty = state.sides.player.hand.length === 0;
    const aiEmpty = state.sides.ai.hand.length === 0;
    const bothEmpty = playerEmpty && aiEmpty;
    const onePassedOtherEmpty =
      (state.sides.player.passed && aiEmpty) ||
      (state.sides.ai.passed && playerEmpty);
    if (!bothEmpty && !onePassedOtherEmpty) {
      return null;
    }
    if (
      state.activePlayer === 'player' &&
      !state.sides.player.passed &&
      playerEmpty
    ) {
      return { action: { type: 'PASS', actor: 'player' }, delayMs: 180 };
    }
    if (
      state.activePlayer === 'ai' &&
      !state.sides.ai.passed &&
      aiEmpty
    ) {
      return { action: { type: 'PASS', actor: 'ai' }, delayMs: 240 };
    }
  }
  return null;
}

