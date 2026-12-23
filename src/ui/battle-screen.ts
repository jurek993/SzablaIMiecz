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
import type { BattleViewOutcome } from '../game/battle-session';
import {
  createBattleView,
  sanitizeBattleEventsForViewer,
  type BattleView,
} from '../game/battle-view';
import {
  canPlayCardAsBluff,
  canPlayToReserve,
  canSpendFireBoost,
  describeArtilleryShotPreview,
  describeBluffPlay,
  describeBribePreview,
  describeFortificationPlay,
  describeHiddenOrderPlay,
  describeLogisticsPlay,
  describeMercenaryLoyaltyWarnings,
  describeReconPlay,
  doesPlayTriggerSalwa,
  doesReconNeedRowChoice,
  getArtilleryFireStatus,
  getAvailableOrders,
  getCardTargetCandidates,
  getCountermarchPositions,
  getFortificationPlayBlockReason,
  getGraveTargetCandidates,
  getHandDiscardCandidates,
  getHandExchangeCandidates,
  getHerreruelosPositions,
  getHiddenOrderPlayBlockReason,
  getMedicGraveEntries,
  getMercenaryBribeStatus,
  getMercenaryPlayBlockReason,
  getPlayableRows,
  hasVolleyModeChoice,
  isMultiTargetCard,
  isPlaySelectionComplete,
  type ArtilleryBlockReason,
  type BattlePlaySelection,
  type RowInsertionPosition,
} from '../game/battle-queries';
import {
  battleEventsToLog,
  classifyBattleEvent,
  groupBattleLogEntries,
  type BattleLogEntry,
} from '../game/log';
import { previewBattleAction } from '../game/preview';
import {
  getMoraleInfo,
  scoreBattleCard,
  scoreBattleRow,
  scoreBattleSide,
} from '../game/scoring';
import { isMusicEnabled } from '../audio/music';
import {
  animateReconCardFromHand,
  animateReconCardsExit,
  animateReconRevealSequence,
  captureReconExitSnapshots,
  getReconCardTypeLabel,
  getReconFactionSubtitle,
  showRoundStartBanner,
} from './recon-animations';
import { getGraphicUrl, getOptionalGraphicUrl } from './artwork';
import { animateLeaderEvents } from './leader-animations';
import { animateHiddenOrderEvents } from './hidden-order-animations';
import {
  animateMercenaryAndPolishEvents,
  captureBoardAnimationSnapshot,
  type BoardAnimationSnapshot,
} from './mercenary-animations';
import {
  resolveBoardTargetingContext,
  TARGET_CROSSHAIR_SVG,
  targetRefKey,
  type BoardTargetRef,
  type BoardTargetingContext,
} from './battle-targeting';
import {
  destroyBattleBannerQueue,
  getBattleBannerQueue,
} from './toast-queue';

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
const leaderPortraitById: Readonly<Record<string, string>> = {
  pl_l1: 'pl_jan_iii_sobieski',
  pl_l2: 'pl_jan_iii_sobieski',
  fr_l1: 'fr_richelieu',
  fr_l2: 'fr_ludwik_xiii',
  es_l1: 'es_filip_iv',
  es_l2: 'hist_es_alba',
  os_l1: 'os_sultan_murad_iv',
  os_l2: 'os_abaza_mehmed_pasza',
};

function getLeaderPortraitUrl(
  leaderId: string,
  factionHeroArt: string,
): string | undefined {
  return (
    getOptionalGraphicUrl(leaderPortraitById[leaderId] ?? leaderId) ??
    getOptionalGraphicUrl(factionHeroArt)
  );
}

const fireFlameSvg = `<svg class="hud-fire-icon" viewBox="0 0 20 24" aria-hidden="true"><path d="M10.8 1.5c.3 3.4-1.6 5.4-3.2 7.2-1.8 2-3.6 4.1-3.6 7.1 0 3.7 2.8 6.7 6.3 6.7 3.7 0 6.7-3 6.7-6.8 0-3.3-1.9-5.8-3.5-8.1-.5 1.8-1.4 2.8-2.3 3.2.8-2.4 1.3-5.8-.4-9.3z" fill="currentColor"/><path d="M10.2 12.2c.2 1.8-.9 2.9-1.7 3.9-.6.8-1 1.6-1 2.5 0 1.6 1.2 2.8 2.8 2.8 1.6 0 2.9-1.3 2.9-2.9 0-1.9-1.2-3.4-3-6.3z" fill="#fff3c4"/></svg>`;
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

function factionDetails(state: BattleView, player: PlayerId) {
  const side = state.sides[player];
  const faction = factionDefinitions.get(side.factionId);
  if (!faction) throw new RangeError(`Unknown faction: ${side.factionId}`);
  const leader = faction.leaders.find(({ id }) => id === side.leaderId);
  if (!leader) throw new RangeError(`Unknown commander: ${side.leaderId}`);
  return { faction, leader };
}

function cardMarkup(
  state: BattleView,
  player: PlayerId,
  row: BattleRow | null,
  instance: CardInstance,
  selectedCardUid: string | null,
  artillerySourceUid?: string,
  mulliganSelected = false,
  handIndex = 0,
  handCount = 1,
  targeting: BoardTargetingContext | null = null,
  carryoverUids?: ReadonlySet<string>,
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
    definition.mercenary ? 'mercenary-card' : '',
    row !== null && instance.wavering ? 'mercenary-wavering' : '',
    artwork ? '' : 'card-no-art',
  ]
    .filter(Boolean)
    .join(' ');
  const strength =
    row === null
      ? definition.str
      : scoreBattleCard(state, player, row, instance);
  const rowMorale = row !== null ? state.sides[player].morale[row] : 0;
  const isRowWeathered =
    row !== null &&
    ((row === 'close' && state.weather.frost) ||
      (row === 'ranged' && state.weather.fog) ||
      (row === 'siege' && state.weather.rain));
  const isLandsknechtZeal =
    row !== null &&
    definition.id === 'hist_es_landsknechci' &&
    rowMorale >= 2 &&
    !isRowWeathered &&
    !instance.wavering;
  const strengthStateClass =
    row !== null && !definition.traitor && !definition.special
      ? isLandsknechtZeal
        ? ' str-mercenary-zeal'
        : strength < definition.str || instance.wavering
          ? ' str-damaged'
          : strength > definition.str
            ? ' str-boosted'
            : ''
      : '';
  const strengthDisplay = definition.traitor
    ? '🗡️'
    : row !== null && instance.wavering
      ? `<s class="str-orig">${escapeHtml(definition.str)}</s><span class="str-arrow">→</span>${escapeHtml(strength)}`
      : isLandsknechtZeal
        ? `<s class="str-orig">${escapeHtml(definition.str)}</s><span class="str-arrow">→</span>${escapeHtml(strength)}`
        : escapeHtml(strength);
  const purseToneClass =
    row === null
      ? 'merc-purse-gold'
      : rowMorale <= -2
        ? 'merc-purse-red'
        : rowMorale === -1
          ? 'merc-purse-orange'
          : 'merc-purse-gold';
  const purseBadge = definition.mercenary
    ? `<span class="merc-purse-badge ${purseToneClass}" data-merc-morale="${row === null ? 'hand' : rowMorale <= -2 ? 'panic' : rowMorale === -1 ? 'shaky' : 'stable'}" aria-label="Najemnik — lojalność ${row === null ? 'na ręce' : getMoraleInfo(rowMorale).name}" title="Najemnik · morale rzędu: ${escapeHtml(row === null ? 'na ręce' : getMoraleInfo(rowMorale).name)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l-1.5 3.2c3.2 1.1 5.5 4 5.5 7.6 0 4-3.1 7.2-7 7.2s-7-3.2-7-7.2c0-3.6 2.3-6.5 5.5-7.6L9 3z" fill="currentColor"/><path d="M8.5 7.5h7" stroke="#180d04" stroke-width="1.8" stroke-linecap="round"/></svg></span>`
    : '';
  const waverBadge =
    row !== null && instance.wavering
      ? '<span class="merc-waver-badge" aria-label="Wahanie -2">-2</span>'
      : '';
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
    definition.effectIcon &&
    definition.effectIcon !== rowIcon &&
    !definition.mercenary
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
    <div class="card-art-placeholder" aria-hidden="true"><div class="card-skeleton-shimmer"></div><span class="card-placeholder-faction">${escapeHtml(faction?.emblem ?? '🃏')} ${escapeHtml(faction?.name ?? 'Neutralna')}</span><strong class="card-placeholder-name">${escapeHtml(definition.name)}</strong></div>
    ${artwork ? `<img class="card-art" data-card-art src="${escapeHtml(artwork)}" alt="${escapeHtml(definition.name)}" draggable="false" decoding="async">` : ''}
    ${definition.artillery ? `<div class="artillery-charges" aria-label="Ładunki ${instance.charges ?? definition.charges}">${Array.from({ length: definition.charges ?? 0 }, (_, i) => `<span class="${i < (instance.charges ?? definition.charges ?? 0) ? 'loaded' : 'spent'}">●</span>`).join('')}</div>` : ''}
    <div class="card-vignette"></div>
    <div class="card-str${strengthStateClass}">${strengthDisplay}</div>
    ${purseBadge}
    ${waverBadge}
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
    const blockReason =
      player === 'player' && state.phase !== 'RECON'
        ? (getFortificationPlayBlockReason(state, 'player', definition) ??
          getHiddenOrderPlayBlockReason(state, 'player', definition) ??
          getMercenaryPlayBlockReason(instance))
        : null;
    const isBlockedByPending =
      state.pendingHiddenOrderActivation !== null ||
      state.pendingFortificationRetaliation !== null;
    const canDrag =
      !blockReason &&
      !isBlockedByPending &&
      player === 'player' &&
      state.phase === 'PLAYER_TURN' &&
      state.activePlayer === 'player' &&
      !state.sides.player.passed;
    const cardTitle = blockReason
      ? `title="${escapeHtml(blockReason)}"`
      : definition.artillery ||
          definition.fortification ||
          definition.mercenary ||
          definition.hiddenOrder ||
          definition.hiddenOrderCounter
        ? `title="${escapeHtml([definition.desc, definition.flavor, definition.lore].filter(Boolean).join(' ') || definition.name)}"`
        : '';
    const mid = (handCount - 1) / 2;
    const offset = handIndex - mid;
    const fanAngle = Math.max(-7, Math.min(7, offset * 1.4));
    const fanLift = Math.min(10, Math.abs(offset) * 1.6);
    const fanStyle = `style="--fan-angle:${fanAngle.toFixed(2)}deg;--fan-lift:${fanLift.toFixed(1)}px"`;
    const isReconPicked =
      state.phase === 'RECON' &&
      state.reconResult === null &&
      instance.uid === selectedCardUid;
    const cardBtn = `<button type="button" class="${classes}${blockReason ? ' card-disabled' : ''}${isReconPicked ? ' recon-picked' : ''}" data-action="select-card" data-card-uid="${escapeHtml(instance.uid)}" draggable="${canDrag}" aria-label="Wybierz kartę ${escapeHtml(definition.name)}${blockReason ? ` — ${escapeHtml(blockReason)}` : ''}" aria-pressed="${instance.uid === selectedCardUid}" ${blockReason ? 'aria-disabled="true"' : ''} ${cardTitle} ${fanStyle}>${contents}</button>`;
    return `<div class="hand-card-wrap${instance.uid === selectedCardUid ? ' is-selected' : ''}${isReconPicked ? ' is-recon-picked' : ''}">${cardBtn}</div>`;
  }
  if (row !== null && targeting?.active && targeting.mode !== 'medic-grave') {
    const isLegalCard = targeting.legalCardUids.has(instance.uid);
    const isPicked = targeting.pickedCardUids.has(instance.uid);
    const isSelectedTarget = targeting.selectedKey === `card:${instance.uid}`;
    if (isLegalCard) {
      let actionAttr = '';
      let extraClasses = ' board-target-legal';
      let quickPreview = '';
      if (targeting.mode === 'artillery' && artillerySourceUid) {
        const shotPreview = describeArtilleryShotPreview(
          state,
          'player',
          artillerySourceUid,
          { row, cardUid: instance.uid },
        );
        actionAttr = `data-side="ai" data-row="${row}" data-action="choose-artillery-target" data-card-uid="${escapeHtml(instance.uid)}" title="${escapeHtml(shotPreview.text)}" aria-label="${escapeHtml(shotPreview.text)}"`;
        extraClasses += ` artillery-target-card${shotPreview.intercepted ? ' artillery-behind-wall' : ''}`;
        quickPreview = `<span class="artillery-target-preview">${escapeHtml(shotPreview.shortText)}</span>`;
      } else if (targeting.mode === 'hidden-order-unit') {
        actionAttr = `data-side="${player}" data-row="${row}" data-action="choose-hidden-order-unit" data-card-uid="${escapeHtml(instance.uid)}" aria-label="Cel rozkazu: ${escapeHtml(definition.name)}"`;
      } else if (targeting.mode === 'retaliation') {
        actionAttr = `data-side="${player}" data-row="${row}" data-action="choose-retaliation-target" data-card-uid="${escapeHtml(instance.uid)}" aria-label="Cel odwetu: ${escapeHtml(definition.name)}"`;
      } else if (targeting.mode === 'card-unit') {
        const cardPreview = targeting.cardPreviews.get(instance.uid);
        const pickedIdx = isPicked
          ? [...targeting.pickedCardUids].indexOf(instance.uid) + 1
          : 0;
        if (isPicked) {
          extraClasses += ' board-target-picked';
        }
        if (cardPreview?.intercepted) {
          extraClasses += ' artillery-behind-wall';
        }
        const previewSummary = cardPreview
          ? `${definition.name}: ${cardPreview.lines.join(' · ') || cardPreview.shortText}`
          : `Cel: ${definition.name}`;
        actionAttr = `data-side="${player}" data-row="${row}" data-action="choose-target" data-value="${escapeHtml(instance.uid)}" data-card-uid="${escapeHtml(instance.uid)}" title="${escapeHtml(previewSummary)}" aria-label="${escapeHtml(previewSummary)}"`;
        if (isPicked) {
          quickPreview = `<span class="artillery-target-preview target-picked-badge">✓ Cel ${pickedIdx}</span>`;
        } else if (cardPreview) {
          quickPreview = `<span class="artillery-target-preview">${escapeHtml(cardPreview.shortText)}</span>`;
        }
      } else if (targeting.mode === 'salwa-unit') {
        const cardPreview = targeting.cardPreviews.get(instance.uid);
        if (cardPreview?.intercepted) {
          extraClasses += ' artillery-behind-wall';
        }
        const previewSummary = cardPreview
          ? `Salwa — ${definition.name}: ${cardPreview.lines.join(' · ') || cardPreview.shortText}`
          : `Cel Salwy: ${definition.name}`;
        actionAttr = `data-side="${player}" data-row="${row}" data-action="choose-salwa-target" data-value="${escapeHtml(instance.uid)}" data-card-uid="${escapeHtml(instance.uid)}" title="${escapeHtml(previewSummary)}" aria-label="${escapeHtml(previewSummary)}"`;
        if (cardPreview) {
          quickPreview = `<span class="artillery-target-preview">${escapeHtml(cardPreview.shortText)}</span>`;
        }
      }
      const popover =
        isSelectedTarget && targeting.selectedPreview
          ? `<div class="target-preview-popover" role="status"><strong>${escapeHtml(targeting.selectedPreview.shortText)}</strong>${targeting.selectedPreview.lines
              .filter((l) => l !== targeting.selectedPreview!.shortText)
              .map((l) => `<span>${escapeHtml(l)}</span>`)
              .join('')}</div>`
          : '';
      return `<button type="button" class="${classes}${extraClasses}${isSelectedTarget ? ' board-target-selected' : ''}" ${actionAttr}>${TARGET_CROSSHAIR_SVG}${quickPreview}${contents}${popover}</button>`;
    }
    const immuneHint = definition.hero ? 'Bohater: odporny na efekt' : '';
    return `<div class="${classes} board-target-dimmed" data-side="${player}" data-row="${row}" data-card-uid="${escapeHtml(instance.uid)}"${immuneHint ? ` title="${escapeHtml(immuneHint)}"` : ''}>${contents}</div>`;
  }
  const strengthBreakdown = (() => {
    if (definition.traitor || definition.special) return '';
    const parts: string[] = [`bazowa ${definition.str}`];
    if (instance.bonus > 0) parts.push(`bonus +${instance.bonus}`);
    if ((instance.terrainPenalty ?? 0) < 0) {
      parts.push(`teren ${instance.terrainPenalty}`);
    }
    if (instance.damage > 0) parts.push(`obrażenia −${instance.damage}`);
    if (instance.wavering) parts.push('wahanie −2');
    if (isLandsknechtZeal) parts.push('Zapał +2');
    const rowDebuff = state.sides[player].rowDebuff[row];
    if (rowDebuff > 0) parts.push(`osłabienie rzędu −${rowDebuff}`);
    if (state.sides[player].horn[row] && state.sides[player].morale[row] > -2) {
      parts.push('Róg +2');
    }
    return `Siła: ${strength} (${parts.join(', ')}). `;
  })();
  const carryoverBadge =
    carryoverUids?.has(instance.uid)
      ? '<span class="carryover-badge" title="Jednostka zostaje na stole na kolejną rundę" aria-label="Zostaje między rundami">⚓</span>'
      : '';
  return `<div class="${classes}" data-side="${player}" data-row="${row}" data-card-uid="${escapeHtml(instance.uid)}" title="${escapeHtml(strengthBreakdown + ([definition.desc, definition.lore].filter(Boolean).join(' ') || definition.name))}">${contents}${carryoverBadge}</div>`;
}

function fortificationSlotMarkup(
  state: BattleView,
  player: PlayerId,
  artillerySourceUid?: string,
  targeting: BoardTargetingContext | null = null,
): string {
  const side = state.sides[player];
  const fort = side.fortification;
  const shieldSvg = `<svg class="fort-shield-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2L4 5v6c0 5.2 3.4 9.7 8 11 4.6-1.3 8-5.8 8-11V5l-8-3z" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>`;

  if (!fort && !side.fortificationDestroyed) {
    return `<div class="fortification-slot fort-empty" data-side="${player}" data-fort-state="empty" aria-label="${player === 'ai' ? 'Umocnienie wroga: brak' : 'Twoje Umocnienie: brak'}">${shieldSvg}<span class="fort-empty-label">Umocnienie</span></div>`;
  }

  if (!fort && side.fortificationDestroyed) {
    const destroyedCard = [...side.grave]
      .reverse()
      .find((card) => cardDefinitions.get(card.definitionId)?.fortification);
    const def = destroyedCard
      ? cardDefinitions.get(destroyedCard.definitionId)
      : undefined;
    const maxDefense = def?.defense ?? 4;
    const artwork = def ? getOptionalGraphicUrl(def.id) : undefined;
    const segments = Array.from({ length: maxDefense }, () => '<span class="fort-seg cracked" aria-hidden="true"></span>').join('');
    return `<div class="fortification-slot fort-destroyed fort-stage-destroyed" data-side="${player}" data-fort-state="destroyed" aria-label="${escapeHtml(def?.name ?? 'Umocnienie')} — Zniszczone">
      ${artwork ? `<div class="fort-thumb-wrap"><img class="fort-thumb" src="${escapeHtml(artwork)}" alt="${escapeHtml(def?.name ?? 'Umocnienie')}" draggable="false"></div>` : shieldSvg}
      <div class="fort-info">
        <div class="fort-head"><span class="fort-name">${escapeHtml(def?.name ?? 'Umocnienie')}</span><span class="fort-status-tag">Zniszczone</span></div>
        <div class="fort-defense-row"><div class="fort-segments">${segments}</div><span class="fort-count">0/${maxDefense}</span></div>
      </div>
    </div>`;
  }

  const def = cardDefinitions.get(fort!.definitionId);
  const name = def?.name ?? fort!.definitionId;
  const artwork = getOptionalGraphicUrl(fort!.definitionId);
  const stageClass =
    fort!.defense === 1
      ? 'fort-stage-critical'
      : fort!.defense <= fort!.maxDefense / 2
        ? 'fort-stage-damaged'
        : 'fort-stage-intact';
  const segments = Array.from({ length: fort!.maxDefense }, (_, i) =>
    `<span class="fort-seg ${i < fort!.defense ? 'full' : 'cracked'}" style="--seg-index:${i}" aria-hidden="true"></span>`,
  ).join('');
  const inner = `
    ${artwork ? `<div class="fort-thumb-wrap"><img class="fort-thumb" src="${escapeHtml(artwork)}" alt="${escapeHtml(name)}" draggable="false"></div>` : shieldSvg}
    <div class="fort-info">
      <div class="fort-head"><span class="fort-name">${escapeHtml(name)}</span></div>
      <div class="fort-defense-row"><div class="fort-segments">${segments}</div><span class="fort-count">${fort!.defense}/${fort!.maxDefense}</span></div>
    </div>`;

  if (player === 'ai' && artillerySourceUid) {
    const status = getArtilleryFireStatus(state, 'player', artillerySourceUid);
    if (status.canFire && status.fortificationTarget) {
      const shotPreview = describeArtilleryShotPreview(
        state,
        'player',
        artillerySourceUid,
        { targetFortification: true },
      );
      const isSelected = targeting?.selectedKey === 'fort:ai';
      const popover =
        isSelected && targeting?.selectedPreview
          ? `<div class="target-preview-popover" role="status"><strong>${escapeHtml(targeting.selectedPreview.shortText)}</strong>${targeting.selectedPreview.lines
              .filter((l) => l !== targeting.selectedPreview!.shortText)
              .map((l) => `<span>${escapeHtml(l)}</span>`)
              .join('')}</div>`
          : '';
      return `<button type="button" class="fortification-slot fort-active ${stageClass} fortification-true-target board-target-legal${isSelected ? ' board-target-selected' : ''}" data-side="ai" data-fort-state="active" data-fort-defense="${fort!.defense}" data-action="choose-artillery-fortification" title="${escapeHtml(shotPreview.text)}" aria-label="Celuj w ${escapeHtml(name)}: ${escapeHtml(shotPreview.text)}">${TARGET_CROSSHAIR_SVG}${inner}<span class="fort-target-preview">${escapeHtml(shotPreview.shortText)}</span>${popover}</button>`;
    }
  }

  return `<div class="fortification-slot fort-active ${stageClass}" data-side="${player}" data-fort-state="active" data-fort-defense="${fort!.defense}" title="${escapeHtml([def?.desc, def?.flavor].filter(Boolean).join(' ') || name)}" aria-label="${escapeHtml(name)}, Obrona ${fort!.defense} z ${fort!.maxDefense}">${inner}</div>`;
}

function fortificationDomeMarkup(state: BattleView, player: PlayerId): string {
  if (!state.sides[player].fortification) return '';
  return `<svg class="fortification-dome" data-side="${player}" viewBox="0 0 1000 320" preserveAspectRatio="none" aria-hidden="true">
    <path class="fort-dome-arc" d="M 10,308 Q 500,12 990,308" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/>
    <path class="fort-dome-glow" d="M 10,308 Q 500,12 990,308" fill="none" stroke="currentColor" stroke-width="6" vector-effect="non-scaling-stroke"/>
  </svg>`;
}

function hiddenOrderSlotMarkup(
  state: BattleView,
  player: PlayerId,
  artillerySourceUid?: string,
  inspectedSide: PlayerId | null = null,
  targeting: BoardTargetingContext | null = null,
): string {
  const side = state.sides[player];
  const order = side.hiddenOrder;
  const { faction } = factionDetails(state, player);

  if (!order) {
    return `<div class="hidden-order-slot hidden-order-empty" data-side="${player}" data-order-state="empty" aria-label="${player === 'ai' ? 'Slot rozkazu wroga: pusty' : 'Twój slot rozkazu: pusty'}"><div class="order-empty-outline"><span class="order-empty-label">Rozkaz</span></div></div>`;
  }

  const isOwner = player === 'player';
  const canSeeIdentity = isOwner || order.revealedToOpponent;
  const revealedDef = canSeeIdentity
    ? cardDefinitions.get(order.definitionId)
    : undefined;
  const urgentClass = order.counter <= 1 ? ' order-counter-urgent' : '';
  const shieldSvg = `<svg class="order-dur-shield" viewBox="0 0 18 20" aria-hidden="true"><path d="M9 1.5L2.5 4v5.2c0 4.4 2.8 8.1 6.5 9.3 3.7-1.2 6.5-4.9 6.5-9.3V4L9 1.5z"/></svg>`;
  const durabilitySegments = Array.from({ length: order.maxDurability }, (_, i) => {
    const intact = i < order.durability;
    return `<span class="order-dur-seg ${intact ? 'full' : 'cracked'}" aria-hidden="true">${shieldSvg}</span>`;
  }).join('');

  const ownerHint =
    isOwner && revealedDef
      ? `<span class="order-owner-hint" title="${escapeHtml(revealedDef.name)}"><span class="order-owner-icon" aria-hidden="true">${order.isBluff ? '🎭' : '📜'}</span><span class="order-owner-name">${escapeHtml(revealedDef.name)}</span></span>`
      : '';

  // Wax seal SVG + faction emblem (pure CSS/SVG, no image file)
  const cardBack = `
    <div class="hidden-order-card-back faction-back-${escapeHtml(side.factionId)}" aria-hidden="true">
      <div class="order-leather-frame">
        <svg class="order-wax-seal-svg" viewBox="0 0 48 48">
          <path d="M24 3c3 0 4.5 2.5 7.4 2.8 2.9.3 5.7-1.4 7.8.7 2.1 2.1.4 4.9.7 7.8.3 2.9 2.8 4.4 2.8 7.4s-2.5 4.5-2.8 7.4c-.3 2.9 1.4 5.7-.7 7.8-2.1 2.1-4.9.4-7.8.7-2.9.3-4.4 2.8-7.4 2.8s-4.5-2.5-7.4-2.8c-2.9-.3-5.7 1.4-7.8-.7-2.1-2.1-.4-4.9-.7-7.8C7.8 26.2 5.3 24.7 5.3 21.7s2.5-4.5 2.8-7.4c.3-2.9-1.4-5.7.7-7.8 2.1-2.1 4.9-.4 7.8-.7C19.5 5.5 21 3 24 3z" fill="url(#waxGrad-${player})" stroke="#f2c478" stroke-width="1.2"/>
          <defs>
            <radialGradient id="waxGrad-${player}" cx="38%" cy="32%" r="68%">
              <stop offset="0%" stop-color="#c9362b"/>
              <stop offset="65%" stop-color="#8b1b16"/>
              <stop offset="100%" stop-color="#4e0c0a"/>
            </radialGradient>
          </defs>
        </svg>
        <span class="order-seal-emblem">${escapeHtml(faction.emblem)}</span>
        ${ownerHint}
      </div>
      <span class="order-counter-badge${urgentClass}" data-order-counter="${order.counter}" aria-label="Licznik ${order.counter}">${order.counter}</span>
      ${!isOwner && order.revealedToOpponent ? '<span class="order-recon-eye-badge" title="Odkryto Zwiadem" aria-label="Odkryto Zwiadem">👁️</span>' : ''}
    </div>
    <div class="order-durability-bar" data-order-durability="${order.durability}" aria-label="Wytrzymałość ${order.durability}/${order.maxDurability}">
      ${durabilitySegments}
    </div>`;

  const revealedPill =
    !isOwner && order.revealedToOpponent && revealedDef
      ? `<span class="order-revealed-name" title="Odkryto Zwiadem: ${escapeHtml(revealedDef.name)}">👁️ ${escapeHtml(revealedDef.name)}</span>`
      : '';

  const inspectPopover =
    inspectedSide === player
      ? (() => {
          if (isOwner && revealedDef) {
            const kindLabel = order.isBluff
              ? '🎭 Pusty rozkaz (blef)'
              : '📜 Ukryty rozkaz';
            const effectText = order.isBluff
              ? 'Przy liczniku 0 wraca na rękę bez efektu. Zniszczony trafia na cmentarz.'
              : (revealedDef.desc ?? revealedDef.name);
            return `<div class="hidden-order-inspect-popover popover-${player}" role="dialog" aria-label="Podgląd Twojego rozkazu"><strong>${escapeHtml(revealedDef.name)}</strong><span class="inspect-kind">${kindLabel}</span><p>${escapeHtml(effectText)}</p><span class="inspect-meta">Licznik: ${order.counter} · Wytrzymałość: ${order.durability}/${order.maxDurability}</span></div>`;
          }
          if (!isOwner && order.revealedToOpponent && revealedDef) {
            return `<div class="hidden-order-inspect-popover popover-${player}" role="dialog" aria-label="Odkryty rozkaz przeciwnika"><strong>👁️ ${escapeHtml(revealedDef.name)}</strong><span class="inspect-kind">Odkryto przez Zwiad i podsłuch</span><p>${escapeHtml(revealedDef.desc ?? revealedDef.name)}</p><span class="inspect-meta">Licznik: ${order.counter} · Wytrzymałość: ${order.durability}/${order.maxDurability}</span></div>`;
          }
          return `<div class="hidden-order-inspect-popover popover-${player}" role="dialog" aria-label="Zakryty rozkaz przeciwnika"><strong>Zakryty rozkaz</strong><p>Zakryty rozkaz, licznik ${order.counter}, Wytrzymałość ${order.durability}/${order.maxDurability}</p></div>`;
        })()
      : '';

  if (player === 'ai' && artillerySourceUid) {
    const status = getArtilleryFireStatus(state, 'player', artillerySourceUid);
    if (status.canFire && status.hiddenOrderTarget) {
      const shotPreview = describeArtilleryShotPreview(
        state,
        'player',
        artillerySourceUid,
        { targetHiddenOrder: true },
      );
      const targetLabel =
        order.revealedToOpponent && revealedDef
          ? revealedDef.name
          : 'Zakryty rozkaz';
      const isSelected = targeting?.selectedKey === 'order:ai';
      const popover =
        isSelected && targeting?.selectedPreview
          ? `<div class="target-preview-popover" role="status"><strong>${escapeHtml(targeting.selectedPreview.shortText)}</strong>${targeting.selectedPreview.lines
              .filter((l) => l !== targeting.selectedPreview!.shortText)
              .map((l) => `<span>${escapeHtml(l)}</span>`)
              .join('')}</div>`
          : '';
      return `<div class="hidden-order-slot-wrap"><button type="button" class="hidden-order-slot hidden-order-active hidden-order-target board-target-legal${isSelected ? ' board-target-selected' : ''}${urgentClass}${shotPreview.intercepted ? ' artillery-behind-wall' : ''}" data-side="ai" data-order-state="active" data-order-counter="${order.counter}" data-order-durability="${order.durability}" data-action="choose-artillery-hidden-order" title="${escapeHtml(shotPreview.text)}" aria-label="Celuj w ${escapeHtml(targetLabel)}: ${escapeHtml(shotPreview.text)}">${TARGET_CROSSHAIR_SVG}${cardBack}${revealedPill}<span class="order-target-preview">${escapeHtml(shotPreview.shortText)}</span>${popover}</button></div>`;
    }
  }
  const reconTargetClass =
    player === 'ai' && targeting?.mode === 'recon-order'
      ? ' board-target-legal board-target-selected'
      : '';

  const tooltip =
    isOwner && revealedDef
      ? `${revealedDef.name}${order.isBluff ? ' (Pusty rozkaz — blef)' : ''}: ${order.isBluff ? 'Przy aktywacji wraca na rękę bez efektu.' : (revealedDef.desc ?? '')} Licznik ${order.counter}, Wytrzymałość ${order.durability}/${order.maxDurability}.`
      : !isOwner && order.revealedToOpponent && revealedDef
        ? `👁️ ${revealedDef.name} — licznik ${order.counter}, Wytrzymałość ${order.durability}/${order.maxDurability}`
        : `Zakryty rozkaz, licznik ${order.counter}, Wytrzymałość ${order.durability}/${order.maxDurability}`;

  const ariaLabel =
    isOwner && revealedDef
      ? `Twój zakryty rozkaz: ${revealedDef.name}, licznik ${order.counter}, Wytrzymałość ${order.durability}/${order.maxDurability}`
      : !isOwner && order.revealedToOpponent && revealedDef
        ? `Odkryty rozkaz przeciwnika: ${revealedDef.name}, licznik ${order.counter}, Wytrzymałość ${order.durability}/${order.maxDurability}`
        : `Zakryty rozkaz, licznik ${order.counter}, Wytrzymałość ${order.durability}/${order.maxDurability}`;

  return `<div class="hidden-order-slot-wrap"><button type="button" class="hidden-order-slot hidden-order-active${urgentClass}${reconTargetClass}${!isOwner && order.revealedToOpponent ? ' hidden-order-revealed' : ''}" data-side="${player}" data-order-state="active" data-order-counter="${order.counter}" data-order-durability="${order.durability}" data-action="inspect-hidden-order" title="${escapeHtml(tooltip)}" aria-label="${escapeHtml(ariaLabel)}" aria-expanded="${inspectedSide === player}">${reconTargetClass ? TARGET_CROSSHAIR_SVG : ''}${cardBack}${revealedPill}</button>${inspectPopover}</div>`;
}

function targetingBarMarkup(targeting: BoardTargetingContext): string {
  if (!targeting.active) return '';
  const volleyModeBtns = targeting.hasVolleyModeToggle
    ? `<div class="targeting-mode-group" role="group" aria-label="Tryb celowania Tatarów"><button type="button" class="action-pill targeting-mode-btn${targeting.volleyMode === 'split' ? ' selected' : ''}" data-action="choose-volley-mode" data-value="split" aria-pressed="${targeting.volleyMode === 'split'}">2 cele po 2</button><button type="button" class="action-pill targeting-mode-btn${targeting.volleyMode === 'single' ? ' selected' : ''}" data-action="choose-volley-mode" data-value="single" aria-pressed="${targeting.volleyMode === 'single'}">1 cel 4</button></div>`
    : '';
  const rowChoiceBtns = targeting.rowChoice
    ? `<div class="targeting-mode-group" role="group" aria-label="Wybierz rząd">${targeting.rowChoice.rows
        .map(
          (r) =>
            `<button type="button" class="action-pill targeting-mode-btn${targeting.rowChoice?.selected === r ? ' selected' : ''}" data-action="choose-row" data-value="${r}" aria-pressed="${targeting.rowChoice?.selected === r}">${escapeHtml(rowName(r))}</button>`,
        )
        .join('')}</div>`
    : '';
  const confirmBtn = targeting.canConfirm
    ? `<button type="button" class="action-pill targeting-confirm-btn" data-action="confirm-board-target">Potwierdź</button>`
    : '';
  const cancelBtn = targeting.canCancel
    ? `<button type="button" class="action-pill targeting-cancel-btn" data-action="cancel-board-target">Anuluj</button>`
    : '';
  return `<div class="targeting-bar" role="status" aria-live="polite"><span class="targeting-bar-label">${TARGET_CROSSHAIR_SVG}<strong>${escapeHtml(targeting.prompt)}</strong></span><div class="targeting-bar-actions">${volleyModeBtns}${rowChoiceBtns}${confirmBtn}${cancelBtn}</div></div>`;
}

function medicGraveOverlayMarkup(
  state: BattleView,
  selectedCardUid: string | null,
  targeting: BoardTargetingContext,
): string {
  if (targeting.mode !== 'medic-grave' || !selectedCardUid) return '';
  const medicCard = state.sides.player.hand.find((c) => c.uid === selectedCardUid);
  if (!medicCard) return '';
  const medicDef = cardDefinition(medicCard);
  const entries = getMedicGraveEntries(state, 'player', selectedCardUid);
  const cardsHtml = entries
    .map((entry) => {
      const artwork = getOptionalGraphicUrl(entry.definition.id);
      const rowLabel = entry.targetRow ? rowName(entry.targetRow) : 'Specjalna';
      const artMarkup = artwork
        ? `<img class="medic-grave-art" src="${escapeHtml(artwork)}" alt="${escapeHtml(entry.definition.name)}" draggable="false">`
        : `<span class="medic-grave-art-fallback" aria-hidden="true">${entry.definition.hero ? '👑' : entry.definition.special ? '📜' : '⚔️'}</span>`;
      if (!entry.eligible) {
        return `<div class="medic-grave-card medic-grave-card-disabled" data-card-uid="${escapeHtml(entry.uid)}" aria-disabled="true">
          <div class="medic-grave-thumb">${artMarkup}<span class="medic-grave-str">${entry.definition.special || entry.definition.traitor ? '★' : entry.definition.str}</span></div>
          <div class="medic-grave-meta">
            <strong class="medic-grave-name">${escapeHtml(entry.definition.name)}</strong>
            <span class="medic-grave-row">${escapeHtml(rowLabel)}</span>
            <span class="medic-grave-reason">${escapeHtml(entry.disabledReason ?? 'Nie można wskrzesić')}</span>
          </div>
        </div>`;
      }
      const previewStr = entry.revivedStrength ?? entry.definition.str;
      return `<button type="button" class="medic-grave-card medic-grave-card-eligible" data-action="choose-medic-revive" data-card-uid="${escapeHtml(entry.uid)}" aria-label="Wskrześ ${escapeHtml(entry.definition.name)} (${escapeHtml(rowLabel)}, siła po wskrzeszeniu: ${previewStr})">
        <div class="medic-grave-thumb">${artMarkup}<span class="medic-grave-str">${entry.definition.str}</span></div>
        <div class="medic-grave-meta">
          <strong class="medic-grave-name">${escapeHtml(entry.definition.name)}</strong>
          <span class="medic-grave-row">${escapeHtml(rowLabel)}</span>
          <span class="medic-grave-preview">Po wskrzeszeniu: <b>${previewStr}</b></span>
        </div>
      </button>`;
    })
    .join('');

  return `<div class="medic-grave-overlay" role="dialog" aria-modal="false" aria-label="${escapeHtml(medicDef.name)} — wybór karty z cmentarza">
    <div class="medic-grave-panel">
      <header class="medic-grave-header">
        <div class="medic-grave-title">
          <span class="medic-grave-icon" aria-hidden="true">✚</span>
          <div>
            <h3>${escapeHtml(medicDef.name)} — Cmentarz</h3>
            <p>Kliknij kartę, aby wskrzesić ją na jej rząd.</p>
          </div>
        </div>
        <button type="button" class="action-pill targeting-cancel-btn" data-action="cancel-board-target">Anuluj</button>
      </header>
      <div class="medic-grave-grid">${cardsHtml}</div>
    </div>
  </div>`;
}

function laneMarkup(
  state: BattleView,
  player: PlayerId,
  row: BattleRow,
  artillerySourceUid?: string,
  highlightedTarget?: { side: PlayerId; row: BattleRow } | null,
  targeting: BoardTargetingContext | null = null,
  carryoverUids?: ReadonlySet<string>,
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
  const moraleBadge = `<span class="lane-pill lane-morale ${moraleClass}" data-morale-level="${morale.level}" title="${escapeHtml(moraleTitle)}">${escapeHtml(moraleLabel)}</span>`;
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
    (side.rowBonus?.[row] ?? 0) > 0
      ? `<span class="lane-pill lane-row-bonus">📜 +${escapeHtml(side.rowBonus[row])}</span>`
      : '',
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
      const artilleryStatus =
        player === 'player' && def.artillery && !targeting?.active
          ? getArtilleryFireStatus(state, 'player', instance.uid)
          : null;
      const artilleryButton = artilleryStatus
        ? `<button type="button" class="action-pill artillery-fire" data-action="fire-artillery" data-card-uid="${escapeHtml(instance.uid)}" title="${escapeHtml(artilleryButtonTitle(artilleryStatus.reason))}" ${artilleryStatus.canFire ? '' : 'disabled'}><span>🎯 Celuj</span><small>${artilleryStatus.shotCost}💥 · ${instance.charges ?? def.charges ?? 0}</small></button>`
        : '';
      const bribeStatus =
        player === 'ai' && def.mercenary && !targeting?.active
          ? getMercenaryBribeStatus(state, 'player', row, instance.uid)
          : null;
      const bribeButton = bribeStatus
        ? `<button type="button" class="action-pill merc-bribe-btn" data-action="start-bribe" data-card-uid="${escapeHtml(instance.uid)}" data-row="${row}" title="${escapeHtml(bribeStatus.canBribe ? 'Przekup najemnika (odrzuć 1 kartę z ręki)' : (bribeStatus.blockMessage ?? 'Przekupienie niedostępne'))}" aria-label="Przekup ${escapeHtml(def.name)}${bribeStatus.canBribe ? '' : ` — ${escapeHtml(bribeStatus.blockMessage ?? 'niedostępne')}`}" ${bribeStatus.canBribe ? '' : 'disabled'}>💰 Przekup</button>`
        : '';
      return cardMarkup(state, player, row, instance, null, artillerySourceUid, false, 0, 1, targeting, carryoverUids) + artilleryButton + bribeButton;
    })
    .join('');
  const isRowOrderTarget = targeting?.mode === 'hidden-order-row';
  const rowKey = `${player}:${row}`;
  const isLegalRow = isRowOrderTarget && targeting.legalRows.has(rowKey);
  const isSelectedRow = isRowOrderTarget && targeting.selectedKey === `row:${rowKey}`;
  const rowPreviewPopover =
    isSelectedRow && targeting.selectedPreview
      ? `<div class="target-preview-popover lane-preview-popover" role="status"><strong>${escapeHtml(targeting.selectedPreview.shortText)}</strong>${targeting.selectedPreview.lines.map((l) => `<span>${escapeHtml(l)}</span>`).join('')}</div>`
      : '';
  const isHighlightedTarget =
    highlightedTarget?.side === player && highlightedTarget?.row === row;
  const rowClass = [
    player === 'ai' ? 'lane enemy-lane' : 'lane player-lane',
    isHighlightedTarget ? 'lane-target-highlight' : '',
    isLegalRow ? 'lane-target-legal' : '',
    isSelectedRow ? 'lane-target-selected' : '',
    isRowOrderTarget && !isLegalRow ? 'lane-target-dimmed' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const actionAttributes = isLegalRow
    ? 'data-action="choose-hidden-order-row" role="button" tabindex="0"'
    : player === 'player'
      ? 'data-action="play-row" role="button" tabindex="0"'
      : 'role="group"';

  return `<div class="${rowClass} ${weather}" data-side="${player}" data-row="${row}" ${actionAttributes} aria-label="${player === 'ai' ? 'Wróg' : 'Gracz'} — ${rowInfo.name}">
    <div class="lane-meta"><span class="lane-icon">${rowInfo.icon}</span><span class="lane-pts" id="pts-${player}-${row}" data-score="${score.total}">${score.total}</span><div class="lane-badges">${badges}</div></div>
    <div class="lane-cards" id="cards-${player}-${row}">${cards}</div>
    ${isLegalRow ? TARGET_CROSSHAIR_SVG : ''}${rowPreviewPopover}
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

function sideHeaderMarkup(
  state: BattleView,
  player: PlayerId,
  terrain: { icon: string; name: string; desc: string },
  weatherMarkup = '',
): string {
  const side = state.sides[player];
  const { faction, leader } = factionDetails(state, player);
  const score = scoreBattleSide(state, player);
  const otherScore = scoreBattleSide(state, player === 'player' ? 'ai' : 'player');
  const leading = score > otherScore;
  const enemy = player === 'ai';
  const factionPortrait = getOptionalGraphicUrl(`emblem_${faction.id}`);
  const leaderPortrait = getLeaderPortraitUrl(leader.id, faction.heroArt);
  const leaderAvailable = !enemy && canUseLeader(state, 'player');
  const leaderUsed = side.leaderUsed;
  const leaderShortName = leader.name.split(' — ')[0] ?? leader.name;
  const fireMarkup = `<span class="hud-fire${side.fireTokens > 0 ? ' fire-ready' : ''}"${enemy ? '' : ' id="hudFireBtn"'} data-fire="${side.fireTokens}" title="Ogień (${side.fireTokens}/3): zdobywany za zagranie w Dystansie lub Oblężeniu (poza Lasem). Wydaj 1 Ogień przy zagraniu Walki Wręcz, by dać jej +2 siły." aria-label="Ogień ${side.fireTokens}">${fireFlameSvg}<span class="hud-fire-count">${side.fireTokens}</span></span>`;
  const terrainMarkup = enemy
    ? `<span class="hud-terrain" id="hudTerrainPill" title="${escapeHtml(terrain.desc)}">${escapeHtml(terrain.icon)} <span>${escapeHtml(terrain.name)}</span></span>`
    : '';
  const reserveMarkup = side.reserve
    ? `<span class="hud-reserve" title="${enemy ? 'Odwód wroga' : `Odwód (${side.reserve.row})`}">🕶️</span>`
    : '';
  const leaderInner = `${leaderPortrait ? `<img class="hud-leader-img" src="${escapeHtml(leaderPortrait)}" alt="${escapeHtml(leaderShortName)}" draggable="false">` : `<span class="hud-leader-fallback">${escapeHtml(faction.emblem)}</span>`}`;
  const leaderMarkup = leaderAvailable
    ? `<button type="button" class="hud-leader-portrait is-ready" data-action="use-leader" title="${escapeHtml(leader.name)} — ${escapeHtml(leader.desc)}" aria-label="Użyj Dowódcy: ${escapeHtml(leaderShortName)}">${leaderInner}</button>`
    : `<div class="hud-leader-portrait${leaderUsed ? ' is-used' : ' is-ready'}" title="${escapeHtml(leader.name)}${leaderUsed ? ' (użyty)' : ''}" aria-label="${enemy ? 'Dowódca wroga: ' : ''}${escapeHtml(leaderShortName)}${leaderUsed ? ' (użyty)' : ''}">${leaderInner}</div>`;
  return `<div class="${enemy ? 'hud-enemy' : 'player-stats'} hud-side-bar" data-side="${player}">
    <div class="hud-identity">
      <div class="hud-faction-portrait" aria-hidden="true">${factionPortrait ? `<img src="${escapeHtml(factionPortrait)}" alt="" draggable="false">` : `<span>${escapeHtml(faction.emblem)}</span>`}</div>
      <div class="side-info">
        <div class="side-primary-row">
          <span class="side-name">${escapeHtml(faction.name)}${side.passed ? ' (PAS)' : ''}</span>
          ${gemsMarkup(side.gems, player)}
          <div class="hud-score${enemy ? ' enemy' : ''}${leading ? ' leading' : ''}" id="${enemy ? 'enemyTotalScore' : 'playerTotalScore'}" data-score="${score}">${score}</div>
        </div>
        <div class="side-secondary-row">
          ${fireMarkup}
          ${terrainMarkup}
          ${weatherMarkup ? `<span class="weather-pills" id="weatherPills">${weatherMarkup}</span>` : ''}
          ${reserveMarkup}
          <span class="hud-sub hud-counts" title="Karty na ręce i w talii">🃏${side.hand.length}/${side.deck.length}</span>
        </div>
      </div>
    </div>
    <div class="hud-resources">
      <div class="powder-meter"${enemy ? '' : ' id="hudPowderPill"'} data-powder="${side.powder}" role="img" aria-label="Proch: ${side.powder}/3. Strzał artylerii kosztuje 1, ciężkie działa 2. +1 na start Rundy 2 i 3." title="Proch: ${side.powder}/3. Strzał artylerii kosztuje 1, ciężkie działa 2. +1 na start Rundy 2 i 3.${side.powder === 3 ? ' Proch pełny, nadwyżka przepada.' : ''}"><strong>Proch</strong><span class="powder-segments">${[0,1,2].map((i) => `<i class="powder-segment${i < side.powder ? ' full' : ''}${side.powder === 3 ? ' capped' : ''}"><svg viewBox="0 0 20 24" aria-hidden="true"><path d="M7 2h6v3l3 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7l3-2zM7 5h6M5 10h10"/></svg></i>`).join('')}</span><b>${side.powder}/3</b></div>
      ${leaderMarkup}
    </div>
  </div>`;
}

interface PlaySelection extends BattlePlaySelection {
  targetCardUids?: string[];
  targetPositions?: number[];
  artillerySourceUid?: string;
}

type BattleConfirmation =
  | { type: 'leader' }
  | { type: 'order'; order: BattleOrder }
  | { type: 'exit-menu' };

interface BribeSelection {
  targetCardUid: string;
  targetRow: BattleRow;
  discardCardUid?: string;
}

function playCardAction(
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

function isBattleRow(value: string | undefined): value is BattleRow {
  return value === 'close' || value === 'ranged' || value === 'siege';
}

function rowName(row: BattleRow): string {
  return rows.find((item) => item.id === row)?.name ?? row;
}

function artilleryButtonTitle(reason: ArtilleryBlockReason | null): string {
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

function formatInsertionPositionLabel(position: RowInsertionPosition): string {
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

function orderSelectionMarkup(state: BattleView): string {
  const available = getAvailableOrders(state, 'player');
  if (available.length === 0) return '';

  return `<div class="selection-panel order-panel" aria-label="Wybór rozkazu"><strong>Wybierz rozkaz na tę rundę (każdy dostępny raz na bitwę)</strong><div class="selection-group">${available
    .map((id) => {
      const { icon, label, description } = orderDescriptions[id];
      return `<button type="button" class="action-pill selection-option order-option" data-action="choose-order" data-value="${id}"><span class="order-option-title">${icon} ${label}</span><span class="order-description">${escapeHtml(description)}</span></button>`;
    })
    .join('')}</div></div>`;
}

function confirmationMarkup(
  state: BattleView,
  confirmation: BattleConfirmation | null,
): string {
  if (!confirmation) return '';
  const message =
    confirmation.type === 'leader'
      ? 'Użyć zdolności Dowódcy?'
      : confirmation.type === 'exit-menu'
        ? 'Wyjść do menu? Zapis bitwy zostanie zachowany do wznowienia.'
        : `Potwierdź rozkaz: ${orderDescriptions[confirmation.order].label}?`;
  const loyaltyWarnings =
    confirmation.type === 'leader'
      ? describeMercenaryLoyaltyWarnings(state, {
          type: 'USE_LEADER',
          actor: 'player',
        })
      : [];
  const warningMarkup =
    loyaltyWarnings.length > 0
      ? `<ul class="loyalty-warning-list">${loyaltyWarnings.map((w) => `<li class="preview-loyalty-warning">⚠️ ${escapeHtml(w)}</li>`).join('')}</ul>`
      : '';
  return `<div class="selection-panel confirmation-panel" role="group" aria-label="Potwierdzenie wyboru"><strong>${escapeHtml(message)}</strong>${warningMarkup}<div class="selection-group"><button type="button" class="action-pill selection-option" data-action="confirm-selection">Potwierdź</button><button type="button" class="action-pill selection-option" data-action="cancel-selection">Anuluj</button></div></div>`;
}

function bribePanelMarkup(
  state: BattleView,
  bribeSelection: BribeSelection | null,
): string {
  if (!bribeSelection) return '';
  const targetCard = state.sides.ai.board[bribeSelection.targetRow].find(
    (card) => card.uid === bribeSelection.targetCardUid,
  );
  if (!targetCard) return '';
  const targetDef = cardDefinition(targetCard);
  const moraleInfo = getMoraleInfo(state.sides.ai.morale[bribeSelection.targetRow]);
  const handButtons = state.sides.player.hand
    .map((card) => {
      const def = cardDefinition(card);
      const selected = bribeSelection.discardCardUid === card.uid;
      return selectionButton(
        'choose-bribe-discard',
        `${def.name}${def.special ? '' : ` (${def.str})`}`,
        card.uid,
        selected,
      );
    })
    .join('');

  const preview = bribeSelection.discardCardUid
    ? describeBribePreview(
        state,
        'player',
        bribeSelection.targetRow,
        bribeSelection.targetCardUid,
        bribeSelection.discardCardUid,
      )
    : null;
  const formatDelta = (delta: number) => (delta > 0 ? `+${delta}` : `${delta}`);
  const previewMarkup = preview
    ? `<div class="action-preview bribe-preview" aria-label="Podgląd przekupienia"><strong>Podgląd przekupienia</strong><span>Gracz ${formatDelta(preview.scoreDeltaPlayer)} • AI ${formatDelta(preview.scoreDeltaAi)}</span><ul>${preview.lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul></div>`
    : '';

  return `<div class="selection-panel bribe-panel" role="group" aria-label="Przekupienie najemnika"><strong>💰 Przekup: ${escapeHtml(targetDef.name)} (${escapeHtml(rowName(bribeSelection.targetRow))} · morale: ${escapeHtml(moraleInfo.name)})</strong><span class="selection-card-desc">Wybierz 1 kartę z ręki do odrzucenia na cmentarz (zużywa turę):</span><div class="selection-group" aria-label="Wybierz kartę do odrzucenia">${handButtons}</div>${previewMarkup}<div class="selection-group selection-actions">${selectionButton('confirm-bribe', 'Potwierdź przekupienie', undefined, false, !bribeSelection.discardCardUid)}${selectionButton('cancel-bribe', 'Anuluj', undefined, false)}</div></div>`;
}

function maneuverPanelMarkup(state: BattleView): string {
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

function mulliganMarkup(state: BattleView, selected: ReadonlySet<string>): string {
  if (state.phase !== 'MULLIGAN') return '';
  const limit = getMulliganLimit(state);
  const cards = state.sides.player.hand.map((card) => {
    return cardMarkup(state, 'player', null, card, null, undefined, selected.has(card.uid));
  }).join('');
  return `<div class="mulligan-modal-backdrop"><section class="mulligan-modal" role="dialog" aria-modal="true" aria-label="Wymiana kart"><header class="mulligan-modal-head"><h2>Wymiana kart — Runda ${state.round}</h2><span class="mulligan-count">Zaznaczono: ${selected.size} / ${limit}</span></header><p class="mulligan-hint">Zaznacz do ${limit} kart do wymiany. Zamienniki pochodzą z Twojej talii. Przytrzymaj kartę, aby zobaczyć szczegóły.</p><div class="mulligan-grid">${cards}</div><footer class="mulligan-modal-foot"><button type="button" class="action-pill round-btn" data-action="finish-mulligan">${selected.size ? `🔄 Wymień zaznaczone (${selected.size}/${limit}) i walcz!` : `⚔️ Bez wymiany — walcz! (Runda ${state.round})`}</button></footer></section></div>`;
}

function reconRevealedCardFaceMarkup(
  definitionId: string,
  strength: number,
  cardTypeLabel: string,
): string {
  const def = cardDefinitions.get(definitionId);
  const name = def?.name ?? definitionId;
  const faction = def ? factionDefinitions.get(def.faction) : undefined;
  const artwork = getOptionalGraphicUrl(definitionId);
  return `
    <div class="recon-card-face-art">
      ${artwork ? `<img src="${escapeHtml(artwork)}" alt="${escapeHtml(name)}" draggable="false">` : `<div class="recon-card-face-fallback">${escapeHtml(faction?.emblem ?? '🃏')}</div>`}
      <div class="recon-card-face-vignette"></div>
      <span class="recon-card-face-str">${strength}</span>
      <span class="recon-card-face-type">${escapeHtml(cardTypeLabel)}</span>
      <div class="recon-card-face-name">${escapeHtml(name)}</div>
    </div>`;
}

function reconMarkup(
  state: BattleView,
  reconSelectedCardUid: string | null,
  reconRevealedSettled = false,
): string {
  if (state.phase !== 'RECON') return '';
  const playerFaction = factionDefinitions.get(state.sides.player.factionId);
  const aiFaction = factionDefinitions.get(state.sides.ai.factionId);
  const playerSubtitle = getReconFactionSubtitle(state.sides.player.factionId);
  const aiSubtitle = getReconFactionSubtitle(state.sides.ai.factionId);
  const playerPortrait = playerFaction ? getGraphicUrl(playerFaction.heroArt) : '';
  const aiPortrait = aiFaction ? getGraphicUrl(aiFaction.heroArt) : '';
  const result = state.reconResult;
  const settledClass = reconRevealedSettled ? ' is-flipped is-settled' : '';
  const visibleClass = reconRevealedSettled ? ' is-visible' : '';

  const renderSlot = (side: PlayerId): string => {
    const faction = side === 'player' ? playerFaction : aiFaction;
    const subtitle = side === 'player' ? playerSubtitle : aiSubtitle;
    const portrait = side === 'player' ? playerPortrait : aiPortrait;
    const sideLabel = side === 'player' ? 'Twoja karta' : 'Karta przeciwnika';

    let cardHtml: string;
    if (!result) {
      if (side === 'player') {
        if (reconSelectedCardUid) {
          cardHtml = `<div class="recon-card-shell recon-card-back recon-player-picked" aria-label="Wybrana zakryta karta"><div class="recon-back-crest">${escapeHtml(faction?.emblem ?? '🦅')}</div><span class="recon-back-label">Zakryta karta</span></div>`;
        } else {
          cardHtml = `<div class="recon-card-shell recon-card-empty" aria-label="Puste miejsce na kartę"><span>Kliknij kartę<br>w ręce poniżej</span></div>`;
        }
      } else {
        cardHtml = `<div class="recon-card-shell recon-card-back recon-ai-enter" aria-label="Zakryta karta przeciwnika"><div class="recon-back-crest">${escapeHtml(faction?.emblem ?? '⚔️')}</div><span class="recon-back-label">Zakryta karta</span></div>`;
      }
    } else {
      const bid = result.bids[side];
      const isWinner = result.winner === side;
      const outcomeClass = isWinner ? ' recon-card-winner' : ' recon-card-loser';
      const typeLabel = getReconCardTypeLabel(bid.cardType);
      cardHtml = `
        <div class="recon-card-shell recon-flip-card${settledClass}${outcomeClass}" data-recon-card="${side}">
          <div class="recon-flip-inner">
            <div class="recon-flip-back">
              <div class="recon-back-crest">${escapeHtml(faction?.emblem ?? '⚔️')}</div>
              <span class="recon-back-label">Rekonesans</span>
            </div>
            <div class="recon-flip-front">
              ${reconRevealedCardFaceMarkup(bid.definitionId, bid.strength, typeLabel)}
            </div>
          </div>
        </div>`;
    }

    return `
      <div class="recon-slot" data-recon-side="${side}">
        <div class="recon-side-header">
          <div class="recon-portrait-wrap">
            ${portrait ? `<img class="recon-portrait" src="${escapeHtml(portrait)}" alt="${escapeHtml(faction?.name ?? sideLabel)}">` : ''}
            <span class="recon-emblem" aria-hidden="true">${escapeHtml(faction?.emblem ?? '⚔️')}</span>
          </div>
          <div class="recon-side-meta">
            <strong>${escapeHtml(faction?.name ?? sideLabel)}</strong>
            <span class="recon-side-subtitle">${escapeHtml(subtitle)}</span>
          </div>
        </div>
        ${cardHtml}
      </div>`;
  };

  let centerCoinMarkup = '';
  let comparisonMarkup = '';
  let verdictMarkup = '';

  if (result) {
    const pBid = result.bids.player;
    const aBid = result.bids.ai;
    const pType = getReconCardTypeLabel(pBid.cardType);
    const aType = getReconCardTypeLabel(aBid.cardType);
    const cmpSymbol =
      pBid.strength > aBid.strength
        ? '>'
        : pBid.strength < aBid.strength
          ? '<'
          : '=';
    const winType = getReconCardTypeLabel(result.bids[result.winner].cardType);

    if (result.reason === 'coin') {
      const coinSide = result.coinWinner ?? result.winner;
      const coinFaction = coinSide === 'player' ? playerFaction : aiFaction;
      const coinText = coinSide === 'player' ? 'TY' : 'WRÓG';
      centerCoinMarkup = `
        <div class="recon-coin-stage${reconRevealedSettled ? ' is-coin-done' : ''}" data-coin-winner="${coinSide}" aria-label="Rzut monetą">
          <div class="recon-coin">
            <div class="recon-coin-face recon-coin-front">
              <span class="recon-coin-emblem">${escapeHtml(coinFaction?.emblem ?? '🪙')}</span>
              <strong class="recon-coin-label">${coinText}</strong>
            </div>
            <div class="recon-coin-face recon-coin-back">
              <span class="recon-coin-emblem">🪙</span>
              <strong class="recon-coin-label">LOS</strong>
            </div>
          </div>
          <div class="recon-coin-flash" aria-hidden="true"></div>
        </div>`;
    }

    const tieDetail =
      result.reason === 'type'
        ? `<p class="recon-tie-note">Remis siły. Rozstrzyga typ: <strong>Walka Wręcz &gt; Dystans &gt; Oblężenie &gt; specjalna</strong> · Wygrywa: <span class="recon-win-type">${escapeHtml(winType)}</span></p>`
        : result.reason === 'coin'
          ? '<p class="recon-tie-note recon-coin-note">Remis siły i typu. Moneta decyduje. Karty wracają na rękę.</p>'
          : '';

    comparisonMarkup = `
      <div class="recon-comparison${visibleClass}">
        <div class="recon-compare-row">
          <span class="recon-compare-str">Siła: <strong>${pBid.strength}</strong> <span class="recon-compare-op">${cmpSymbol}</span> <strong>${aBid.strength}</strong></span>
          <span class="recon-compare-types">Typ: <strong>${escapeHtml(pType)}</strong> vs <strong>${escapeHtml(aType)}</strong></span>
        </div>
        ${tieDetail}
      </div>`;

    const verdictText =
      result.winner === 'player'
        ? 'Zaczynasz bitwę'
        : 'Przeciwnik zaczyna bitwę';
    const arrowMarkup =
      result.winner === 'player'
        ? '<span class="recon-verdict-arrow" aria-hidden="true">◀</span>'
        : '<span class="recon-verdict-arrow" aria-hidden="true">▶</span>';
    verdictMarkup = `
      <div class="recon-verdict recon-verdict-${result.winner}${visibleClass}" role="status" aria-live="polite">
        ${result.winner === 'player' ? `${arrowMarkup}<strong>${verdictText}</strong>` : `<strong>${verdictText}</strong>${arrowMarkup}`}
      </div>`;
  }

  const footerButtons = !result
    ? `<button type="button" class="action-pill round-btn recon-confirm-btn" data-action="confirm-recon" ${reconSelectedCardUid ? '' : 'disabled'}>⚔️ Wyślij rekonesans</button>${reconSelectedCardUid ? '<button type="button" class="action-pill recon-cancel-btn" data-action="cancel-recon-card">↩ Zmień kartę</button>' : ''}`
    : '<button type="button" class="action-pill round-btn recon-start-btn" data-action="finish-recon">⚔️ Do bitwy</button>';

  return `
    <div class="recon-overlay" role="dialog" aria-modal="false" aria-label="Rekonesans">
      <div class="recon-panel">
        <header class="recon-header">
          <div class="recon-title-row">
            <h2>Rekonesans</h2>
            <span class="recon-faction-pill">${escapeHtml(playerFaction?.emblem ?? '🦅')} ${escapeHtml(playerSubtitle)}</span>
          </div>
          <p class="recon-rule">Wybierz kartę. Wyższa siła zaczyna bitwę (remis: typ Walka Wręcz &gt; Dystans &gt; Oblężenie &gt; specjalna; obie karty trafią na cmentarz). Remis siły i typu: rzut monetą i obie karty wracają na rękę.</p>
        </header>
        <div class="recon-arena${result?.reason === 'coin' ? ' has-coin' : ''}">
          ${renderSlot('player')}
          ${centerCoinMarkup || '<div class="recon-vs-badge" aria-hidden="true">VS</div>'}
          ${renderSlot('ai')}
        </div>
        ${comparisonMarkup}
        ${verdictMarkup}
        <footer class="recon-footer">${footerButtons}</footer>
      </div>
    </div>`;
}

function playSelectionMarkup(
  state: BattleView,
  selectedCardUid: string | null,
  selection: PlaySelection | null,
  targeting?: BoardTargetingContext,
): string {
  if (selection?.artillerySourceUid) return '';
  if (targeting?.mode === 'medic-grave') return '';
  if (!selectedCardUid || !selection) return '';
  const selectedCard = state.sides.player.hand.find(
    (instance) => instance.uid === selectedCardUid,
  );
  if (!selectedCard) return '';
  const definition = cardDefinition(selectedCard);
  const ability = definition.ability;
  const isBluffMode = selection.playAsBluff === true;
  const isRealHiddenOrder = definition.hiddenOrder === true && !isBluffMode;
  const isRecon = definition.hiddenOrderCounter === true && !isBluffMode;
  const hasExtraPanelChoices =
    isBluffMode ||
    isRealHiddenOrder ||
    isRecon ||
    ability === 'hist_markietanka' ||
    (ability === 'hist_galeon' && state.terrainId === 'port') ||
    ability === 'hist_pasek' ||
    ability === 'hist_tatarzy_kr' ||
    ability === 'hist_herreruelos' ||
    ability === 'hist_kontrmarsz' ||
    ability === 'hist_cabinet_noir' ||
    ability === 'hist_chirurg' ||
    canPlayToReserve(state, 'player', definition) ||
    canSpendFireBoost(
      state,
      'player',
      definition,
      selection.row,
      selection.targetCardUid === 'RESERVE',
    );
  if (
    (targeting?.mode === 'card-unit' || targeting?.mode === 'salwa-unit') &&
    !hasExtraPanelChoices
  ) {
    return '';
  }
  const controls: string[] = [];

  if (!isBluffMode && !isRealHiddenOrder) {
    const availableRows = getPlayableRows(definition, state, 'player');
    if (availableRows.length > 1) {
      controls.push(
        `<div class="selection-group" aria-label="Wybierz rząd">${availableRows
          .map((row) =>
            selectionButton(
              'choose-row',
              rowName(row),
              row,
              selection.row === row,
            ),
          )
          .join('')}</div>`,
      );
    }
  }

  if (!isBluffMode && ability === 'hist_markietanka') {
    controls.push(
      `<div class="selection-group" aria-label="Wybierz wsparcie">${selectionButton('choose-market', '💥 +1 Proch', 'powder', selection.marketChoice === 'powder', state.sides.player.powder >= 3)}${selectionButton('choose-market', '🕶️ Podejrzyj odwód', 'scout', selection.marketChoice === 'scout')}</div>`,
    );
  }

  const exchangeCandidates = getHandExchangeCandidates(
    state,
    'player',
    selectedCardUid,
  );

  if (!isBluffMode && ability === 'hist_galeon' && state.terrainId === 'port') {
    const hasExchange = exchangeCandidates.length > 0;
    const noPortOption = state.sides.player.powder >= 3 && !hasExchange;
    controls.push(
      `<div class="selection-group" aria-label="Premia Portu">${selectionButton('choose-port', '💥 +1 Proch', 'powder', selection.portChoice === 'powder', state.sides.player.powder >= 3)}${selectionButton('choose-port', '🃏 Wymień kartę', 'exchange', selection.portChoice === 'exchange', !hasExchange)}${noPortOption ? selectionButton('choose-port', '✓ Pomiń', 'skip', selection.portChoice === 'skip') : ''}</div>`,
    );
  }

  const effectTargets = isBluffMode
    ? []
    : getCardTargetCandidates(state, 'player', definition, {
        row: selection.row,
      });
  if (effectTargets.length > 0) {
    const multiTarget = isMultiTargetCard(definition, selection.volleyMode);
    const pickedCount = multiTarget
      ? (selection.targetCardUids?.length ?? 0)
      : selection.targetCardUid
        ? 1
        : 0;
    const maxTargets = multiTarget ? Math.min(2, effectTargets.length) : 1;
    const hintText = multiTarget
      ? `Kliknij podświetlone karty na planszy (${pickedCount}/${maxTargets})`
      : pickedCount > 0
        ? 'Cel wybrany na planszy — potwierdź lub kliknij inną kartę'
        : 'Kliknij podświetloną kartę celu na planszy';
    controls.push(`<span class="target-board-hint">${escapeHtml(hintText)}</span>`);
  } else if (
    !isBluffMode &&
    (ability === 'siege_dmg_2' ||
      ability === 'siege_dmg_3' ||
      ability === 'charge_dmg_2' ||
      ability === 'volley_2' ||
      ability === 'agile_boost_1' ||
      ability === 'sp_barb_ambush')
  ) {
    controls.push(
      `<span class="target-no-target-hint" role="status">Brak celu — wejdzie jako zwykła jednostka</span>`,
    );
  }

  const graveTargets =
    isBluffMode || ability === 'medic'
      ? []
      : getGraveTargetCandidates(state, 'player', definition);
  if (graveTargets.length > 0) {
    controls.push(
      `<div class="selection-group" aria-label="Wybierz jednostkę z cmentarza">${graveTargets
        .map((target) =>
          selectionButton(
            'choose-target',
            `${target.definition.name} (cmentarz, ${target.definition.str})`,
            target.uid,
            selection.targetCardUid === target.uid,
          ),
        )
        .join('')}</div>`,
    );
  } else if (!isBluffMode && ability === 'medic') {
    controls.push(
      `<span class="target-no-target-hint" role="status">Brak karty do wskrzeszenia — wejdzie jako zwykła jednostka</span>`,
    );
  }

  const discardCandidates = getHandDiscardCandidates(
    state,
    'player',
    selectedCardUid,
  );
  if (
    !isBluffMode &&
    discardCandidates.length > 0 &&
    (ability === 'hist_pasek' ||
      (ability === 'hist_tatarzy_kr' && effectTargets.length > 0))
  ) {
    controls.push(
      `<div class="selection-group" aria-label="${ability === 'hist_tatarzy_kr' ? 'Jeśli cel zginie — odrzuć kartę z ręki' : 'Wybierz kartę do odrzucenia'}">${discardCandidates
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

  if (!isBluffMode && ability === 'hist_herreruelos' && selection.targetCardUid) {
    const positions = getHerreruelosPositions(
      state,
      'player',
      selection.targetCardUid,
    );
    if (positions.length > 0) {
      controls.push(
        `<div class="selection-group" aria-label="Wybierz pozycję">${positions
          .map((position) =>
            selectionButton(
              'choose-position',
              formatInsertionPositionLabel(position),
              position.position,
              selection.targetPosition === position.position,
            ),
          )
          .join('')}</div>`,
      );
    }
  }

  if (
    !isBluffMode &&
    ability === 'hist_kontrmarsz' &&
    (selection.targetCardUids?.length ?? 0) > 0
  ) {
    const positions = getCountermarchPositions(
      state,
      'player',
      selection.targetCardUids ?? [],
      selection.targetPositions,
    );
    if (positions.length > 0) {
      const missingIndex = (selection.targetPositions ?? []).findIndex(
        (pos) => pos === undefined,
      );
      const positionIndex =
        missingIndex >= 0
          ? missingIndex
          : (selection.targetPositions?.length ?? 0);
      controls.push(
        `<div class="selection-group" aria-label="Wybierz pozycję kontrmarszu">${positions
          .map((position) =>
            selectionButton(
              'choose-countermarch-position',
              formatInsertionPositionLabel(position),
              position.position,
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
    !isBluffMode &&
    ability === 'hist_galeon' &&
    selection.portChoice === 'exchange' &&
    exchangeCandidates.length > 0
  ) {
    controls.push(
      `<div class="selection-group" aria-label="Wybierz kartę do wymiany">${exchangeCandidates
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

  if (!isBluffMode && ability === 'hist_cabinet_noir' && exchangeCandidates.length > 0) {
    controls.push(
      `<div class="selection-group" aria-label="Wybierz kartę do wymiany">${exchangeCandidates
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

  const salwaTargets =
    !isBluffMode &&
    doesPlayTriggerSalwa(state, 'player', definition, selection.row)
      ? getCardTargetCandidates(state, 'player', definition, { salwa: true })
      : [];
  if (salwaTargets.length > 1) {
    controls.push(
      `<span class="target-board-hint">${selection.salwaTargetUid ? 'Cel Salwy wybrany na planszy' : 'Salwa: kliknij podświetlony cel na planszy'}</span>`,
    );
  }

  if (
    !isBluffMode &&
    canSpendFireBoost(
      state,
      'player',
      definition,
      selection.row,
      selection.targetCardUid === 'RESERVE',
    )
  ) {
    controls.push(
      `<div class="selection-group">${selectionButton('toggle-fire', selection.spendFireBoost ? '🔥 Ogień: WŁ. (+2)' : '🔥 Ogień: WYŁ.', undefined, selection.spendFireBoost === true)}</div>`,
    );
  }

  if (!isBluffMode && canPlayToReserve(state, 'player', definition)) {
    controls.push(
      `<div class="selection-group">${selectionButton('choose-reserve', '🕶️ Odwód → Walka Wręcz', 'close', selection.targetCardUid === 'RESERVE' && selection.row === 'close')}${selectionButton('choose-reserve', '🕶️ Odwód → Dystans', 'ranged', selection.targetCardUid === 'RESERVE' && selection.row === 'ranged')}</div>`,
    );
  }

  const blockReason =
    getFortificationPlayBlockReason(state, 'player', definition) ??
    getHiddenOrderPlayBlockReason(state, 'player', definition) ??
    getMercenaryPlayBlockReason(selectedCard);
  const canPlay =
    !blockReason &&
    isPlaySelectionComplete(
      state,
      'player',
      selectedCardUid,
      selection,
    );
  const canBluff = canPlayCardAsBluff(state, 'player', selectedCard);
  const bluffDisabledReason = !canBluff
    ? state.sides.player.hiddenOrder !== null
      ? 'Slot rozkazu jest już zajęty'
      : (getMercenaryPlayBlockReason(selectedCard) ?? 'Niedostępne')
    : null;
  const isSpy = !isBluffMode && definition.ability === 'spy';
  const targetSideLabel =
    isBluffMode || isRealHiddenOrder
      ? 'Slot rozkazu (zakryta)'
      : definition.fortification
        ? 'Slot Umocnienia'
        : isRecon && !doesReconNeedRowChoice(state, 'player')
          ? 'Slot rozkazu wroga'
          : isSpy
            ? `${rowName(selection.row)} wroga`
            : rowName(selection.row);
  const artwork = getOptionalGraphicUrl(definition.id);
  const faction = factionDefinitions.get(definition.faction);
  const enlargedArt = `<div class="card-inspect-visual${blockReason ? ' is-blocked' : ''}">
    <div class="card-inspect-art-box">
      <div class="card-art-placeholder" aria-hidden="true"><div class="card-skeleton-shimmer"></div><span class="card-placeholder-faction">${escapeHtml(faction?.emblem ?? '🃏')}</span><strong class="card-placeholder-name">${escapeHtml(definition.name)}</strong></div>
      ${artwork ? `<img class="card-art" data-card-art src="${escapeHtml(artwork)}" alt="${escapeHtml(definition.name)}" draggable="false">` : ''}
      <span class="card-inspect-str">${definition.traitor ? '🗡️' : escapeHtml(definition.str)}</span>
    </div>
  </div>`;
  const metaMarkup = `<div class="selection-meta"><span class="selection-target-row">${isBluffMode ? '🎭' : isRealHiddenOrder ? '📜' : isRecon ? '👁️' : definition.fortification ? '🛡️' : isSpy ? '🎯' : '📍'} ${isBluffMode || isRealHiddenOrder || isRecon || definition.fortification ? 'Cel' : 'Rząd'}: <b>${escapeHtml(targetSideLabel)}</b></span>${!definition.special && !definition.traitor ? `<span class="selection-card-str">Siła: <b>${escapeHtml(definition.str)}</b></span>` : ''}${definition.desc ? `<span class="selection-card-desc">${escapeHtml(definition.desc)}</span>` : ''}${blockReason ? `<span class="card-inspect-block-reason" role="note">⚠️ ${escapeHtml(blockReason)}</span>` : ''}</div>`;
  const playLabel = isBluffMode
    ? 'Zagraj jako Pusty rozkaz'
    : isRealHiddenOrder
      ? 'Zagraj jako Ukryty rozkaz'
      : 'Zagraj';
  const bluffSwitchButton =
    !definition.hiddenOrder
      ? isBluffMode
        ? `<button type="button" class="action-pill selection-option" data-action="toggle-bluff-mode" aria-label="Tryb normalny">Tryb normalny</button>`
        : `<button type="button" class="action-pill selection-option bluff-panel-btn" data-action="select-bluff" data-bluff-card-uid="${escapeHtml(selectedCard.uid)}" aria-label="Zagraj jako Pusty rozkaz"${canBluff ? '' : ' disabled'}>Zagraj jako Pusty rozkaz</button>${bluffDisabledReason ? `<span class="bluff-disabled-reason">${escapeHtml(bluffDisabledReason)}</span>` : ''}`
      : '';
  controls.push(
    `<div class="selection-group selection-actions">${selectionButton('play-selected', playLabel, undefined, false, !canPlay)}${bluffSwitchButton}${selectionButton('cancel-selection', 'Anuluj', undefined, false)}</div>`,
  );

  const previewMarkup = canPlay
    ? (() => {
        if (isBluffMode) {
          const bluffDesc = describeBluffPlay(definition);
          return `<div class="action-preview hidden-order-preview" aria-label="Podgląd wyniku"><strong>Podgląd wyniku · Pusty rozkaz (blef)</strong><ul>${bluffDesc.lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul></div>`;
        }
        if (isRealHiddenOrder) {
          const orderDesc = describeHiddenOrderPlay(state, definition);
          return orderDesc
            ? `<div class="action-preview hidden-order-preview" aria-label="Podgląd wyniku"><strong>Podgląd wyniku · Ukryty rozkaz</strong><ul>${orderDesc.lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul></div>`
            : '';
        }
        if (isRecon) {
          const reconDesc = describeReconPlay(state, 'player', selection.row);
          return `<div class="action-preview hidden-order-preview" aria-label="Podgląd wyniku"><strong>Podgląd wyniku · Zwiad i podsłuch</strong><ul>${reconDesc.lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul></div>`;
        }
        const plannedAction = playCardAction(selectedCardUid, selection);
        const preview = previewBattleAction(state, plannedAction);
        const formatDelta = (delta: number) =>
          delta > 0 ? `+${delta}` : `${delta}`;
        const loyaltyWarnings = describeMercenaryLoyaltyWarnings(
          state,
          plannedAction,
        )
          .map(
            (warning) =>
              `<li class="preview-loyalty-warning">⚠️ ${escapeHtml(warning)}</li>`,
          )
          .join('');
        const events = preview.log
          .map(({ text }) => `<li>${escapeHtml(text)}</li>`)
          .join('');
        const logisticsDescription = describeLogisticsPlay(
          state,
          'player',
          definition,
        );
        const logistics = logisticsDescription
          ? logisticsDescription.lines
              .map((line) => `<li>${escapeHtml(line)}</li>`)
              .join('')
          : '';
        const fortificationDescription = describeFortificationPlay(
          state,
          'player',
          definition,
        );
        const fortification = fortificationDescription
          ? fortificationDescription.lines
              .map((line) => `<li>${escapeHtml(line)}</li>`)
              .join('')
          : '';
        return `<div class="action-preview" aria-label="Podgląd wyniku"><strong>Podgląd wyniku</strong><span>Gracz ${formatDelta(preview.scores.delta.player)} • AI ${formatDelta(preview.scores.delta.ai)}</span>${loyaltyWarnings || events || logistics || fortification ? `<ul>${loyaltyWarnings}${fortification}${events}${logistics}</ul>` : ''}</div>`;
      })()
    : '';

  return `<div class="selection-panel card-inspect-overlay${blockReason ? ' is-card-blocked' : ''}" aria-label="Opcje zagrania">${enlargedArt}<strong>${escapeHtml(definition.name)}</strong><div class="card-inspect-body">${metaMarkup}${controls.join('')}${previewMarkup}</div></div>`;
}

function animateArtilleryShot(
  root: HTMLElement,
  sourceUid: string,
  targetUid: string | null,
  options?: {
    intercepted?: boolean;
    directFortification?: boolean;
    directHiddenOrder?: boolean;
    targetSide?: PlayerId;
  },
): void {
  const targetSide = options?.targetSide ?? 'ai';
  const source = root.querySelector<HTMLElement>(`.board-card[data-card-uid="${CSS.escape(sourceUid)}"]`);
  const target = options?.directFortification
    ? root.querySelector<HTMLElement>(`.fortification-slot[data-side="${targetSide}"]`)
    : options?.directHiddenOrder
      ? root.querySelector<HTMLElement>(`.hidden-order-slot[data-side="${targetSide}"]`)
      : targetUid
        ? root.querySelector<HTMLElement>(`.board-card[data-card-uid="${CSS.escape(targetUid)}"]`)
        : null;
  if (!source || !target) return;
  const from = source.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  const rootBounds = root.getBoundingClientRect();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const targetHalf = root.querySelector<HTMLElement>(targetSide === 'ai' ? '#enemyHalf' : '#playerHalf');
  const domeTopY = targetHalf ? targetHalf.getBoundingClientRect().top + 14 : to.top;
  const impactX = to.left + to.width / 2 - rootBounds.left;
  const impactY = options?.intercepted
    ? Math.max(domeTopY - rootBounds.top, to.top - rootBounds.top - 10)
    : to.top + to.height / 2 - rootBounds.top;

  if (!reduced) {
    const impact = document.createElement('span');
    impact.className = options?.intercepted ? 'artillery-impact-puff fort-dome-deflect' : 'artillery-impact-puff';
    impact.style.left = `${impactX}px`;
    impact.style.top = `${impactY}px`;
    window.setTimeout(() => {
      root.append(impact);
      window.setTimeout(() => impact.remove(), 460);
    }, options?.intercepted ? 420 : 620);
  }

  if (!reduced) {
    const projectile = document.createElement('span');
    projectile.className = options?.intercepted ? 'artillery-projectile fort-projectile-intercept' : 'artillery-projectile';
    const startX = from.left + from.width * 0.72 - rootBounds.left;
    const startY = from.top + from.height * 0.42 - rootBounds.top;
    projectile.style.left = `${startX}px`;
    projectile.style.top = `${startY}px`;
    const deltaX = impactX - startX;
    const deltaY = impactY - startY;
    projectile.style.setProperty('--shot-x', `${deltaX}px`);
    projectile.style.setProperty('--shot-y', `${deltaY}px`);
    projectile.style.setProperty('--shot-mid-x', `${deltaX / 2}px`);
    projectile.style.setProperty('--shot-mid-y', `${deltaY / 2 - 72}px`);
    projectile.style.setProperty('--shot-angle', `${Math.atan2(deltaY, deltaX)}rad`);
    window.setTimeout(() => {
      root.append(projectile);
      window.setTimeout(() => projectile.remove(), options?.intercepted ? 680 : 780);
    }, 0);
  }
  window.setTimeout(() => {
    const currentSource = root.querySelector<HTMLElement>(`.board-card[data-card-uid="${CSS.escape(sourceUid)}"]`);
    currentSource?.classList.add('artillery-recoil', 'artillery-smoke');
    if (reduced && !options?.intercepted && targetUid) {
      const currentTarget = root.querySelector<HTMLElement>(`.board-card[data-card-uid="${CSS.escape(targetUid)}"]`);
      currentTarget?.classList.add('artillery-hit');
      window.setTimeout(() => currentTarget?.classList.remove('artillery-hit'), 500);
    }
    window.setTimeout(() => {
      currentSource?.classList.remove('artillery-recoil', 'artillery-smoke');
    }, reduced ? 500 : 1000);
  }, 50);
}

function animateFortificationEvents(
  root: HTMLElement,
  events: readonly BattleEvent[],
): void {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rootBounds = root.getBoundingClientRect();

  for (const event of events) {
    if (event.type === 'fortification-played') {
      const half = root.querySelector<HTMLElement>(event.actor === 'ai' ? '#enemyHalf' : '#playerHalf');
      const slot = root.querySelector<HTMLElement>(`.fortification-slot[data-side="${event.actor}"]`);
      const dome = half?.querySelector<SVGElement>('.fortification-dome');
      slot?.classList.add('fort-just-played');
      dome?.classList.add('fort-dome-draw');
      window.setTimeout(() => {
        slot?.classList.remove('fort-just-played');
        dome?.classList.remove('fort-dome-draw');
      }, reduced ? 200 : 600);
    } else if (event.type === 'fortification-damaged') {
      const half = root.querySelector<HTMLElement>(event.target === 'ai' ? '#enemyHalf' : '#playerHalf');
      const slot = root.querySelector<HTMLElement>(`.fortification-slot[data-side="${event.target}"]`);
      const dome = half?.querySelector<SVGElement>('.fortification-dome');
      if (dome) {
        dome.classList.add('fort-dome-ripple');
        window.setTimeout(() => dome.classList.remove('fort-dome-ripple'), reduced ? 200 : 650);
      }
      if (slot) {
        slot.classList.add('fort-slot-hit');
        const rect = slot.getBoundingClientRect();
        const badge = document.createElement('span');
        badge.className = 'fort-float-text fort-dmg-float';
        badge.textContent = `-${event.amount}`;
        badge.style.left = `${rect.left + rect.width / 2 - rootBounds.left}px`;
        badge.style.top = `${rect.top - rootBounds.top}px`;
        root.append(badge);
        window.setTimeout(() => {
          badge.remove();
          slot.classList.remove('fort-slot-hit');
        }, reduced ? 450 : 680);
      }
      if (event.areaEffect && half && !reduced) {
        const wave = document.createElement('span');
        wave.className = 'fort-aoe-wave';
        const rect = half.getBoundingClientRect();
        wave.style.left = `${rect.left - rootBounds.left}px`;
        wave.style.top = `${rect.top - rootBounds.top}px`;
        wave.style.width = `${rect.width}px`;
        wave.style.height = `${rect.height}px`;
        root.append(wave);
        window.setTimeout(() => wave.remove(), 650);
      }
    } else if (event.type === 'fortification-destroyed') {
      const half = root.querySelector<HTMLElement>(event.target === 'ai' ? '#enemyHalf' : '#playerHalf');
      const slot = root.querySelector<HTMLElement>(`.fortification-slot[data-side="${event.target}"]`);
      if (half && !reduced) {
        const rect = half.getBoundingClientRect();
        const shatter = document.createElement('div');
        shatter.className = 'fort-shatter-overlay';
        shatter.style.left = `${rect.left - rootBounds.left}px`;
        shatter.style.top = `${rect.top - rootBounds.top}px`;
        shatter.style.width = `${rect.width}px`;
        shatter.style.height = `${rect.height}px`;
        shatter.innerHTML = `<svg viewBox="0 0 200 100" preserveAspectRatio="none" aria-hidden="true"><path class="fort-crack" vector-effect="non-scaling-stroke" d="M100,10 L75,45 L50,80 M100,10 L130,40 L165,75 M100,10 L96,60 L115,90"/></svg><span class="fort-shard s1"></span><span class="fort-shard s2"></span><span class="fort-shard s3"></span><span class="fort-shard s4"></span>`;
        root.append(shatter);
        window.setTimeout(() => shatter.remove(), 880);
      }
      if (slot && !reduced) {
        const rect = slot.getBoundingClientRect();
        const smoke = document.createElement('span');
        smoke.className = 'fort-destroy-smoke';
        smoke.style.left = `${rect.left + rect.width / 2 - rootBounds.left}px`;
        smoke.style.top = `${rect.top + rect.height / 2 - rootBounds.top}px`;
        root.append(smoke);
        window.setTimeout(() => smoke.remove(), 880);
      }
      if (event.definitionId === 'hist_pl_jasna_gora') {
        const closeLane = half?.querySelector<HTMLElement>('.lane[data-row="close"]');
        if (closeLane) {
          closeLane.classList.add('fort-jasna-morale-flash');
          const rect = closeLane.getBoundingClientRect();
          const label = document.createElement('span');
          label.className = 'fort-float-text fort-morale-float';
          label.textContent = 'Morale +1';
          label.style.left = `${rect.left + rect.width / 2 - rootBounds.left}px`;
          label.style.top = `${rect.top + rect.height / 2 - rootBounds.top}px`;
          root.append(label);
          window.setTimeout(() => {
            label.remove();
            closeLane.classList.remove('fort-jasna-morale-flash');
          }, reduced ? 450 : 850);
        }
      }
      if (event.definitionId === 'hist_os_tabor_janczarski' && slot && !reduced) {
        const retaliationDmg = events.find(
          (candidate): candidate is Extract<BattleEvent, { type: 'damage-applied' }> =>
            candidate.type === 'damage-applied' &&
            candidate.actor === event.target &&
            candidate.row === 'close',
        );
        if (retaliationDmg) {
          const targetEl = root.querySelector<HTMLElement>(
            `.board-card[data-card-uid="${CSS.escape(retaliationDmg.cardUid)}"]`,
          );
          if (targetEl) {
            const fromRect = slot.getBoundingClientRect();
            const toRect = targetEl.getBoundingClientRect();
            const proj = document.createElement('span');
            proj.className = 'artillery-projectile fort-retaliation-projectile';
            const sx = fromRect.left + fromRect.width / 2 - rootBounds.left;
            const sy = fromRect.top + fromRect.height / 2 - rootBounds.top;
            const dx = toRect.left + toRect.width / 2 - rootBounds.left - sx;
            const dy = toRect.top + toRect.height / 2 - rootBounds.top - sy;
            proj.style.left = `${sx}px`;
            proj.style.top = `${sy}px`;
            proj.style.setProperty('--shot-x', `${dx}px`);
            proj.style.setProperty('--shot-y', `${dy}px`);
            proj.style.setProperty('--shot-mid-x', `${dx / 2}px`);
            proj.style.setProperty('--shot-mid-y', `${dy / 2 - 40}px`);
            proj.style.setProperty('--shot-angle', `${Math.atan2(dy, dx)}rad`);
            root.append(proj);
            window.setTimeout(() => proj.remove(), 680);
          }
        }
      }
    } else if (event.type === 'fortification-regenerated') {
      const slot = root.querySelector<HTMLElement>(`.fortification-slot[data-side="${event.actor}"]`);
      if (slot) {
        slot.classList.add('fort-regen-flash');
        const rect = slot.getBoundingClientRect();
        const label = document.createElement('span');
        label.className = 'fort-float-text fort-regen-float';
        label.textContent = '+1 Obrony';
        label.style.left = `${rect.left + rect.width / 2 - rootBounds.left}px`;
        label.style.top = `${rect.top - rootBounds.top}px`;
        root.append(label);
        window.setTimeout(() => {
          label.remove();
          slot.classList.remove('fort-regen-flash');
        }, reduced ? 450 : 750);
      }
    }
  }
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

function showBattleActionToast(
  root: HTMLElement,
  side: PlayerId | 'round',
  icon: string,
  text: string,
): void {
  getBattleBannerQueue(root).enqueue({
    kind: 'toast',
    side,
    icon,
    title: text,
    durationMs: 1800,
  });
}

function animateScoreCounters(
  root: HTMLElement,
  preScores: ReadonlyMap<string, number>,
): void {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.querySelectorAll<HTMLElement>('[data-score][id]').forEach((el) => {
    const target = Number(el.dataset.score);
    const prev = preScores.get(el.id);
    if (prev === undefined || !Number.isFinite(target) || prev === target) return;
    el.classList.add('score-ticking');
    if (reduced) {
      window.setTimeout(() => el.classList.remove('score-ticking'), 480);
      return;
    }
    const start = performance.now();
    const duration = 450;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const current = Math.round(prev + (target - prev) * eased);
      el.textContent = String(current);
      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        el.textContent = String(target);
        el.classList.remove('score-ticking');
      }
    };
    requestAnimationFrame(step);
  });
}

function spawnCardFlightAnimation(
  root: HTMLElement,
  rootBounds: DOMRect,
  fromRect: { left: number; top: number; width: number; height: number },
  targetEl: HTMLElement,
  isAi: boolean,
): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const toRect = targetEl.getBoundingClientRect();
  const flyer = targetEl.cloneNode(true) as HTMLElement;
  flyer.classList.remove('just-landed', 'ai-just-landed');
  flyer.classList.add('card-flight-ghost');
  flyer.removeAttribute('data-action');
  flyer.removeAttribute('data-card-uid');
  flyer.setAttribute('aria-hidden', 'true');
  // AI cards always fly at board-card size, never enlarged across rows
  const w = isAi ? toRect.width : Math.min(fromRect.width || toRect.width, toRect.width * 1.15);
  const h = isAi ? toRect.height : Math.min(fromRect.height || toRect.height, toRect.height * 1.15);
  const startX = fromRect.left - rootBounds.left;
  const startY = fromRect.top - rootBounds.top;
  const endX = toRect.left - rootBounds.left;
  const endY = toRect.top - rootBounds.top;
  flyer.style.left = `${startX}px`;
  flyer.style.top = `${startY}px`;
  flyer.style.width = `${w}px`;
  flyer.style.height = `${h}px`;
  flyer.style.setProperty('--flight-dx', `${endX - startX}px`);
  flyer.style.setProperty('--flight-dy', `${endY - startY}px`);
  flyer.style.setProperty('--flight-mid-x', `${(endX - startX) * 0.5}px`);
  flyer.style.setProperty('--flight-mid-y', `${(endY - startY) * 0.5 - 26}px`);
  flyer.style.setProperty('--flight-rot', isAi ? '-3.5deg' : '3.5deg');
  root.append(flyer);

  // Subtle landing dust (max 8 particles)
  window.setTimeout(() => {
    const cx = endX + toRect.width / 2;
    const cy = endY + toRect.height * 0.72;
    for (let i = 0; i < 8; i++) {
      const p = document.createElement('span');
      p.className = 'fx-particle fx-dust';
      p.setAttribute('aria-hidden', 'true');
      const angle = (Math.PI * 2 * i) / 8;
      const dist = 14 + (i % 3) * 8;
      p.style.left = `${cx}px`;
      p.style.top = `${cy}px`;
      p.style.setProperty('--px', `${Math.cos(angle) * dist}px`);
      p.style.setProperty('--py', `${Math.sin(angle) * dist}px`);
      root.append(p);
      window.setTimeout(() => p.remove(), 420);
    }
  }, 340);

  window.setTimeout(() => flyer.remove(), 430);
}

function spawnBoardFloatBadge(
  root: HTMLElement,
  x: number,
  y: number,
  text: string,
  toneClass: string,
  delayMs = 0,
): void {
  const spawn = () => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const badge = document.createElement('span');
    badge.className = `board-float-badge ${toneClass}`;
    badge.setAttribute('aria-hidden', 'true');
    badge.textContent = text;
    badge.style.left = `${x}px`;
    badge.style.top = `${y}px`;
    root.append(badge);
    window.setTimeout(() => badge.remove(), reduced ? 520 : 900);
  };
  if (delayMs > 0) window.setTimeout(spawn, delayMs);
  else spawn();
}

function spawnDamageTracer(
  root: HTMLElement,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const dx = toX - fromX;
  const dy = toY - fromY;
  const length = Math.hypot(dx, dy);
  if (length < 16) return;
  const tracer = document.createElement('span');
  tracer.className = 'damage-tracer';
  tracer.setAttribute('aria-hidden', 'true');
  tracer.style.left = `${fromX}px`;
  tracer.style.top = `${fromY}px`;
  tracer.style.width = `${length}px`;
  tracer.style.setProperty('--tracer-angle', `${Math.atan2(dy, dx)}rad`);
  root.append(tracer);
  window.setTimeout(() => tracer.remove(), 460);
}

function spawnFireEmberFlight(
  root: HTMLElement,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  isCharge = false,
): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ember = document.createElement('span');
  ember.className = isCharge
    ? 'fire-ember-flight fire-charge-streak'
    : 'fire-ember-flight';
  ember.setAttribute('aria-hidden', 'true');
  const dx = toX - fromX;
  const dy = toY - fromY;
  ember.style.left = `${fromX}px`;
  ember.style.top = `${fromY}px`;
  ember.style.setProperty('--ember-x', `${dx}px`);
  ember.style.setProperty('--ember-y', `${dy}px`);
  ember.style.setProperty('--ember-mid-x', `${dx / 2}px`);
  ember.style.setProperty('--ember-mid-y', `${dy / 2 - 28}px`);
  ember.style.setProperty('--ember-angle', `${Math.atan2(dy, dx)}rad`);
  root.append(ember);
  window.setTimeout(() => ember.remove(), isCharge ? 540 : 480);
}

function animateCardStrengthValue(
  cardEl: HTMLElement,
  beforeStr: number | null,
  afterStr: number | null,
  direction: 'up' | 'down',
  reduced: boolean,
): void {
  const strEl = cardEl.querySelector<HTMLElement>('.card-str');
  if (!strEl) return;
  const cls = direction === 'up' ? 'str-pulse-up' : 'str-pulse-down';
  strEl.classList.add(cls);
  window.setTimeout(() => strEl.classList.remove(cls), reduced ? 320 : 520);
  if (
    reduced ||
    beforeStr === null ||
    afterStr === null ||
    beforeStr === afterStr
  ) {
    return;
  }
  const duration = 260;
  const start = performance.now();
  strEl.textContent = String(beforeStr);
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    strEl.textContent = String(Math.round(beforeStr + (afterStr - beforeStr) * eased));
    if (t < 1) {
      window.requestAnimationFrame(step);
    } else {
      strEl.textContent = String(afterStr);
    }
  };
  window.requestAnimationFrame(step);
}

function animateRowReflow(
  root: HTMLElement,
  preBoardRects: ReadonlyMap<string, DOMRect>,
  reduced: boolean,
): void {
  if (reduced) return;
  root.querySelectorAll<HTMLElement>('.board-card[data-card-uid]').forEach((cardEl) => {
    const uid = cardEl.dataset.cardUid;
    if (!uid) return;
    const prev = preBoardRects.get(uid);
    if (!prev) return;
    const next = cardEl.getBoundingClientRect();
    const dx = prev.left - next.left;
    const dy = prev.top - next.top;
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
    cardEl.style.transition = 'none';
    cardEl.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    cardEl.getBoundingClientRect();
    cardEl.style.transition = 'transform 220ms ease-out';
    cardEl.style.transform = 'translate3d(0, 0, 0)';
    window.setTimeout(() => {
      cardEl.style.transition = '';
      cardEl.style.transform = '';
    }, 240);
  });
}

function spawnDeathSmoke(
  root: HTMLElement,
  rootBounds: DOMRect,
  rect: DOMRect,
  delayMs: number,
): void {
  const start = () => {
    const smoke = document.createElement('div');
    smoke.className = 'unit-death-smoke';
    smoke.setAttribute('aria-hidden', 'true');
    smoke.style.left = `${rect.left + rect.width / 2 - rootBounds.left}px`;
    smoke.style.top = `${rect.top + rect.height / 2 - rootBounds.top}px`;
    root.append(smoke);
    window.setTimeout(() => smoke.remove(), 620);
  };
  if (delayMs > 0) window.setTimeout(start, delayMs);
  else start();
}

function spawnReviveFlight(
  root: HTMLElement,
  rootBounds: DOMRect,
  fromRect: { left: number; top: number; width: number; height: number },
  targetEl: HTMLElement,
  reduced: boolean,
): void {
  if (reduced) {
    targetEl.classList.add('unit-revived-glow');
    window.setTimeout(() => targetEl.classList.remove('unit-revived-glow'), 700);
    return;
  }
  const toRect = targetEl.getBoundingClientRect();
  if (toRect.width === 0 || toRect.height === 0) return;

  // Smoke & golden flash at destination
  const smoke = document.createElement('div');
  smoke.className = 'revive-smoke-burst';
  smoke.setAttribute('aria-hidden', 'true');
  smoke.style.left = `${toRect.left + toRect.width / 2 - rootBounds.left}px`;
  smoke.style.top = `${toRect.top + toRect.height / 2 - rootBounds.top}px`;
  root.append(smoke);
  window.setTimeout(() => smoke.remove(), 700);

  const ghost = targetEl.cloneNode(true) as HTMLElement;
  ghost.classList.remove('just-landed', 'ai-just-landed');
  ghost.classList.add('card-revive-flight');
  ghost.removeAttribute('data-action');
  ghost.removeAttribute('data-card-uid');
  ghost.setAttribute('aria-hidden', 'true');
  const startX = fromRect.left - rootBounds.left;
  const startY = fromRect.top - rootBounds.top;
  const endX = toRect.left - rootBounds.left;
  const endY = toRect.top - rootBounds.top;
  ghost.style.left = `${endX}px`;
  ghost.style.top = `${endY}px`;
  ghost.style.width = `${toRect.width}px`;
  ghost.style.height = `${toRect.height}px`;
  ghost.style.transform = `translate3d(${startX - endX}px, ${startY - endY}px, 0) scale(0.84)`;
  ghost.style.opacity = '0.92';
  root.append(ghost);

  targetEl.style.opacity = '0';
  ghost.getBoundingClientRect();
  ghost.style.transition = 'transform 320ms ease-out, opacity 320ms ease-out';
  ghost.style.transform = 'translate3d(0, 0, 0) scale(1.05)';
  ghost.style.opacity = '1';

  window.setTimeout(() => {
    ghost.remove();
    targetEl.style.opacity = '';
    targetEl.classList.add('unit-revived-land', 'unit-revived-glow');
    window.setTimeout(() => {
      targetEl.classList.remove('unit-revived-land', 'unit-revived-glow');
    }, 520);
  }, 320);
}

function animateTableEvents(
  root: HTMLElement,
  events: readonly BattleEvent[],
  newEntries: readonly BattleLogEntry[],
  snapshot: BoardAnimationSnapshot,
  action?: BattleAction,
  medicOriginRect?: DOMRect | null,
): void {
  if (events.length === 0) return;
  const { preBoardRects, preBoardClones, preHandRects, preHandClones, preHandUids, preScores } =
    snapshot;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rootBounds = root.getBoundingClientRect();
  const isArtilleryAction = action?.type === 'FIRE_ARTILLERY';
  const hasLogisticsExplosion = events.some((e) => e.type === 'logistics-exploded');
  const leaderUsedEvent = events.find(
    (e): e is Extract<BattleEvent, { type: 'leader-used' }> => e.type === 'leader-used',
  );

  // Animate numeric score counters smoothly
  animateScoreCounters(root, preScores);

  // Animate newly drawn cards in player hand
  if (!reduced && events.some((e) => e.type === 'cards-drawn' && e.actor === 'player')) {
    root.querySelectorAll<HTMLElement>('#playerHand .hand-card[data-card-uid]').forEach((card) => {
      const uid = card.dataset.cardUid;
      if (uid && !preHandUids.has(uid)) {
        card.classList.add('hand-card-drawn');
        window.setTimeout(() => card.classList.remove('hand-card-drawn'), 420);
      }
    });
  }

  // Animate card-played flight from hand / AI top bar to board slot
  for (const ev of events) {
    if (ev.type === 'card-played') {
      const landed = root.querySelector<HTMLElement>(
        `.board-card[data-card-uid="${CSS.escape(ev.cardUid)}"]`,
      );
      if (landed) {
        const handRect = preHandRects.get(ev.cardUid);
        const topHud = root.querySelector<HTMLElement>('.top-hud');
        const fromRect =
          ev.actor === 'player' && handRect
            ? handRect
            : topHud
              ? {
                  left: topHud.getBoundingClientRect().left + topHud.getBoundingClientRect().width * 0.42,
                  top: topHud.getBoundingClientRect().top + 8,
                  width: 56,
                  height: 74,
                }
              : { left: rootBounds.left + rootBounds.width / 2, top: rootBounds.top + 16, width: 56, height: 74 };
        spawnCardFlightAnimation(root, rootBounds, fromRect, landed, ev.actor === 'ai');
      }
    } else if (ev.type === 'card-discarded' && !reduced) {
      const fromRect = preHandRects.get(ev.cardUid) ?? preBoardRects.get(ev.cardUid);
      const clone = preHandClones.get(ev.cardUid) ?? preBoardClones.get(ev.cardUid);
      if (fromRect && clone) {
        const ghost = clone.cloneNode(true) as HTMLElement;
        ghost.classList.add('card-discard-ghost');
        ghost.removeAttribute('data-action');
        ghost.removeAttribute('data-card-uid');
        ghost.setAttribute('aria-hidden', 'true');
        ghost.style.left = `${fromRect.left - rootBounds.left}px`;
        ghost.style.top = `${fromRect.top - rootBounds.top}px`;
        ghost.style.width = `${fromRect.width}px`;
        ghost.style.height = `${fromRect.height}px`;
        root.append(ghost);
        window.setTimeout(() => ghost.remove(), 420);
      }
    } else if (ev.type === 'round-resolved') {
      root.querySelectorAll<HTMLElement>('.gem:not(.lost)').forEach((gem) => {
        gem.classList.add('gem-pulse-pop');
        window.setTimeout(() => gem.classList.remove('gem-pulse-pop'), 750);
      });
    }
  }

  // 1. Tactical callout banner for AI moves & key global events (leader-used uses dedicated Commander banner)
  const primaryToastEntry = leaderUsedEvent
    ? undefined
    : newEntries.find(({ event }) =>
        (event.type === 'card-played' && event.actor === 'ai') ||
        (event.type === 'fortification-played' && event.actor === 'ai') ||
        (event.type === 'order-selected' && event.actor === 'ai') ||
        (event.type === 'side-passed' && event.actor === 'ai') ||
        (event.type === 'powder-changed' && event.reason === 'shot' && event.actor === 'ai') ||
        event.type === 'weather-changed',
      );
  if (primaryToastEntry) {
    const { event, text } = primaryToastEntry;
    const { icon } = classifyBattleEvent(event);
    const side: PlayerId | 'round' =
      event.type === 'weather-changed'
        ? 'round'
        : 'actor' in event
          ? event.actor
          : 'round';
    const toastText =
      event.type === 'powder-changed' && event.reason === 'shot'
        ? 'Strzał artylerii!'
        : text.replace(/^(?:AI|Gracz)\s+/u, '');
    showBattleActionToast(root, side, icon, toastText);
  }

  // Resolve attacker origin point for damage tracers
  const playedEvent = events.find(
    (e): e is Extract<BattleEvent, { type: 'card-played' }> => e.type === 'card-played',
  );
  const resolveActorOrigin = (actor: PlayerId): { x: number; y: number } | null => {
    if (playedEvent && playedEvent.actor === actor) {
      const playedCard = root.querySelector<HTMLElement>(
        `.board-card[data-card-uid="${CSS.escape(playedEvent.cardUid)}"]`,
      );
      if (playedCard) {
        const r = playedCard.getBoundingClientRect();
        return {
          x: r.left + r.width / 2 - rootBounds.left,
          y: r.top + r.height / 2 - rootBounds.top,
        };
      }
    }
    const half = root.querySelector<HTMLElement>(actor === 'ai' ? '#enemyHalf' : '#playerHalf');
    if (!half) return null;
    const r = half.getBoundingClientRect();
    return {
      x: r.left + r.width * 0.35 - rootBounds.left,
      y: r.top + r.height / 2 - rootBounds.top,
    };
  };

  let damageOffsetIndex = 0;
  for (const event of events) {
    if (event.type === 'damage-applied') {
      if (hasLogisticsExplosion) continue;
      const cardEl = root.querySelector<HTMLElement>(
        `.board-card[data-card-uid="${CSS.escape(event.cardUid)}"]`,
      );
      const rect = cardEl?.getBoundingClientRect() ?? preBoardRects.get(event.cardUid);
      if (!rect) continue;
      const targetX = rect.left + rect.width / 2 - rootBounds.left;
      const targetY = rect.top + rect.height * 0.38 - rootBounds.top;
      const hitDelay = isArtilleryAction ? 420 : damageOffsetIndex * 80;
      damageOffsetIndex += 1;

      const isLeaderOwnDamage =
        leaderUsedEvent !== undefined && event.actor === leaderUsedEvent.actor;
      if (!isArtilleryAction && !isLeaderOwnDamage) {
        const origin = resolveActorOrigin(event.actor);
        if (origin) {
          window.setTimeout(
            () => spawnDamageTracer(root, origin.x, origin.y, targetX, targetY),
            hitDelay,
          );
        }
      }
      if (cardEl) {
        const beforeStrRaw = preBoardClones
          .get(event.cardUid)
          ?.querySelector('.card-str')
          ?.textContent?.trim();
        const afterStrRaw = cardEl
          .querySelector('.card-str')
          ?.textContent?.trim();
        const beforeStr = beforeStrRaw ? Number(beforeStrRaw) : null;
        const afterStr = afterStrRaw ? Number(afterStrRaw) : null;
        window.setTimeout(() => {
          cardEl.classList.add('unit-damaged-hit');
          animateCardStrengthValue(
            cardEl,
            Number.isFinite(beforeStr) ? beforeStr : null,
            Number.isFinite(afterStr) ? afterStr : null,
            'down',
            reduced,
          );
          window.setTimeout(
            () => cardEl.classList.remove('unit-damaged-hit'),
            reduced ? 360 : 620,
          );
        }, hitDelay);
      }
      spawnBoardFloatBadge(root, targetX, targetY, `-${event.amount}`, 'float-damage', hitDelay);
    } else if (event.type === 'unit-died') {
      const rect = preBoardRects.get(event.cardUid);
      const clone = preBoardClones.get(event.cardUid);
      if (rect) {
        const x = rect.left + rect.width / 2 - rootBounds.left;
        const y = rect.top + rect.height * 0.2 - rootBounds.top;
        spawnBoardFloatBadge(root, x, y, '💀 Zniszczono', 'float-death', isArtilleryAction ? 440 : 80);
        if (!reduced && !hasLogisticsExplosion) {
          spawnDeathSmoke(root, rootBounds, rect, isArtilleryAction ? 420 : 40);
        }
      }
      if (rect && clone && !reduced && !hasLogisticsExplosion) {
        const startGhost = () => {
          const ghost = clone.cloneNode(true) as HTMLElement;
          ghost.classList.remove('just-landed', 'ai-just-landed', 'artillery-target-card');
          ghost.classList.add('unit-death-ghost');
          ghost.removeAttribute('data-action');
          ghost.removeAttribute('data-card-uid');
          ghost.setAttribute('aria-hidden', 'true');
          ghost.style.left = `${rect.left}px`;
          ghost.style.top = `${rect.top}px`;
          ghost.style.width = `${rect.width}px`;
          ghost.style.height = `${rect.height}px`;
          root.append(ghost);
          window.setTimeout(() => ghost.remove(), 700);
        };
        if (isArtilleryAction) window.setTimeout(startGhost, 420);
        else startGhost();
      }
    } else if (event.type === 'card-boosted') {
      const cardEl = root.querySelector<HTMLElement>(
        `.board-card[data-card-uid="${CSS.escape(event.cardUid)}"]`,
      );
      if (!cardEl) continue;
      const rect = cardEl.getBoundingClientRect();
      const beforeStrRaw = preBoardClones
        .get(event.cardUid)
        ?.querySelector('.card-str')
        ?.textContent?.trim();
      const afterStrRaw = cardEl
        .querySelector('.card-str')
        ?.textContent?.trim();
      const beforeStr = beforeStrRaw ? Number(beforeStrRaw) : null;
      const afterStr = afterStrRaw ? Number(afterStrRaw) : null;
      cardEl.classList.add('unit-boosted-glow');
      animateCardStrengthValue(
        cardEl,
        Number.isFinite(beforeStr) ? beforeStr : null,
        Number.isFinite(afterStr) ? afterStr : null,
        'up',
        reduced,
      );
      window.setTimeout(
        () => cardEl.classList.remove('unit-boosted-glow'),
        reduced ? 360 : 680,
      );
      spawnBoardFloatBadge(
        root,
        rect.left + rect.width / 2 - rootBounds.left,
        rect.top + rect.height * 0.32 - rootBounds.top,
        `+${event.delta}`,
        'float-boost',
      );
    } else if (event.type === 'morale-changed') {
      const lane = root.querySelector<HTMLElement>(
        `.lane[data-side="${event.target}"][data-row="${event.row}"]`,
      );
      if (!lane) continue;
      const rect = lane.getBoundingClientRect();
      const cls = event.delta > 0 ? 'lane-pulse-pos' : 'lane-pulse-neg';
      lane.classList.add(cls);
      window.setTimeout(() => lane.classList.remove(cls), reduced ? 360 : 720);
      spawnBoardFloatBadge(
        root,
        rect.left + Math.min(rect.width * 0.45, 150) - rootBounds.left,
        rect.top + rect.height / 2 - rootBounds.top,
        `Morale ${event.delta > 0 ? `+${event.delta}` : event.delta}`,
        event.delta > 0 ? 'float-boost' : 'float-damage',
      );
    } else if (event.type === 'horn-activated' || event.type === 'horn-broken') {
      const side = event.type === 'horn-activated' ? event.actor : event.target;
      const lane = root.querySelector<HTMLElement>(
        `.lane[data-side="${side}"][data-row="${event.row}"]`,
      );
      if (!lane) continue;
      const rect = lane.getBoundingClientRect();
      const cls = event.type === 'horn-activated' ? 'lane-pulse-pos' : 'lane-pulse-neg';
      lane.classList.add(cls);
      window.setTimeout(() => lane.classList.remove(cls), reduced ? 360 : 720);
      spawnBoardFloatBadge(
        root,
        rect.left + Math.min(rect.width * 0.45, 150) - rootBounds.left,
        rect.top + rect.height / 2 - rootBounds.top,
        event.type === 'horn-activated' ? '📯 Róg +2' : '📯 Róg złamany!',
        event.type === 'horn-activated' ? 'float-boost' : 'float-damage',
      );
    } else if (event.type === 'row-debuff-changed') {
      const lane = root.querySelector<HTMLElement>(
        `.lane[data-side="${event.target}"][data-row="${event.row}"]`,
      );
      if (!lane) continue;
      const rect = lane.getBoundingClientRect();
      lane.classList.add('lane-pulse-neg');
      window.setTimeout(() => lane.classList.remove('lane-pulse-neg'), reduced ? 360 : 720);
      spawnBoardFloatBadge(
        root,
        rect.left + Math.min(rect.width * 0.45, 150) - rootBounds.left,
        rect.top + rect.height / 2 - rootBounds.top,
        `☣️ -${event.delta}`,
        'float-damage',
      );
    } else if (
      event.type === 'spy-placed' ||
      event.type === 'unit-captured' ||
      event.type === 'unit-revived'
    ) {
      const cardEl = root.querySelector<HTMLElement>(
        `.board-card[data-card-uid="${CSS.escape(event.cardUid)}"]`,
      );
      if (!cardEl) continue;
      const rect = cardEl.getBoundingClientRect();
      if (event.type === 'unit-revived') {
        const fallbackFrom =
          event.actor === 'player'
            ? {
                left: rootBounds.left + rootBounds.width * 0.5 - 32,
                top: rootBounds.top + rootBounds.height * 0.42,
                width: 64,
                height: 88,
              }
            : {
                left: rootBounds.left + rootBounds.width * 0.5 - 32,
                top: rootBounds.top + 18,
                width: 64,
                height: 88,
              };
        spawnReviveFlight(
          root,
          rootBounds,
          medicOriginRect ?? fallbackFrom,
          cardEl,
          reduced,
        );
      }
      const label =
        event.type === 'spy-placed'
          ? '🕵️ Szpieg'
          : event.type === 'unit-captured'
            ? '⛓️ Przejęto!'
            : '✚ Wskrzeszono!';
      const tone = event.type === 'unit-revived' ? 'float-boost' : 'float-order';
      spawnBoardFloatBadge(
        root,
        rect.left + rect.width / 2 - rootBounds.left,
        rect.top + rect.height * 0.25 - rootBounds.top,
        label,
        tone,
        event.type === 'unit-revived' && !reduced ? 220 : 0,
      );
    } else if (event.type === 'fire-changed') {
      const firePill = root.querySelector<HTMLElement>('#hudFireBtn');
      if (event.delta > 0) {
        if (event.actor === 'player' && firePill) {
          const pillRect = firePill.getBoundingClientRect();
          const pillX = pillRect.left + pillRect.width / 2 - rootBounds.left;
          const pillY = pillRect.top + pillRect.height / 2 - rootBounds.top;
          if (playedEvent && playedEvent.actor === 'player') {
            const playedCard = root.querySelector<HTMLElement>(
              `.board-card[data-card-uid="${CSS.escape(playedEvent.cardUid)}"]`,
            );
            if (playedCard) {
              const cardRect = playedCard.getBoundingClientRect();
              spawnFireEmberFlight(
                root,
                cardRect.left + cardRect.width / 2 - rootBounds.left,
                cardRect.top + cardRect.height / 2 - rootBounds.top,
                pillX,
                pillY,
                false,
              );
            }
          }
          firePill.classList.add('fire-pill-ignite');
          window.setTimeout(
            () => firePill.classList.remove('fire-pill-ignite'),
            reduced ? 320 : 620,
          );
          spawnBoardFloatBadge(
            root,
            pillX,
            pillRect.top - rootBounds.top - 4,
            `🔥 +${event.delta}`,
            'float-fire',
          );
        } else if (event.actor === 'ai' && playedEvent && playedEvent.actor === 'ai') {
          const playedCard = root.querySelector<HTMLElement>(
            `.board-card[data-card-uid="${CSS.escape(playedEvent.cardUid)}"]`,
          );
          if (playedCard) {
            const cardRect = playedCard.getBoundingClientRect();
            spawnBoardFloatBadge(
              root,
              cardRect.left + cardRect.width / 2 - rootBounds.left,
              cardRect.top - rootBounds.top,
              `🔥 +${event.delta}`,
              'float-fire',
            );
          }
        }
      } else if (event.delta < 0 && event.reason === 'close-boost') {
        const playedCard =
          playedEvent && playedEvent.actor === event.actor
            ? root.querySelector<HTMLElement>(
                `.board-card[data-card-uid="${CSS.escape(playedEvent.cardUid)}"]`,
              )
            : null;
        if (playedCard) {
          const cardRect = playedCard.getBoundingClientRect();
          const targetX = cardRect.left + cardRect.width / 2 - rootBounds.left;
          const targetY = cardRect.top + cardRect.height / 2 - rootBounds.top;
          if (event.actor === 'player' && firePill) {
            const pillRect = firePill.getBoundingClientRect();
            spawnFireEmberFlight(
              root,
              pillRect.left + pillRect.width / 2 - rootBounds.left,
              pillRect.top + pillRect.height / 2 - rootBounds.top,
              targetX,
              targetY,
              true,
            );
            firePill.classList.add('fire-pill-spent');
            window.setTimeout(
              () => firePill.classList.remove('fire-pill-spent'),
              reduced ? 300 : 520,
            );
          }
          playedCard.classList.add('unit-fire-charged');
          window.setTimeout(
            () => playedCard.classList.remove('unit-fire-charged'),
            reduced ? 360 : 780,
          );
          spawnBoardFloatBadge(
            root,
            targetX,
            cardRect.top + cardRect.height * 0.25 - rootBounds.top,
            '🔥 +2',
            'float-fire',
          );
        }
      } else if (event.delta < 0 && event.reason === 'hist-conde' && event.actor === 'player' && firePill) {
        const condeHit = events.find(
          (candidate): candidate is Extract<BattleEvent, { type: 'damage-applied' }> =>
            candidate.type === 'damage-applied' && candidate.actor === 'player',
        );
        if (condeHit) {
          const targetEl = root.querySelector<HTMLElement>(
            `.board-card[data-card-uid="${CSS.escape(condeHit.cardUid)}"]`,
          );
          const targetRect = targetEl?.getBoundingClientRect() ?? preBoardRects.get(condeHit.cardUid);
          if (targetRect) {
            const pillRect = firePill.getBoundingClientRect();
            spawnFireEmberFlight(
              root,
              pillRect.left + pillRect.width / 2 - rootBounds.left,
              pillRect.top + pillRect.height / 2 - rootBounds.top,
              targetRect.left + targetRect.width / 2 - rootBounds.left,
              targetRect.top + targetRect.height / 2 - rootBounds.top,
              true,
            );
          }
        }
      }
    } else if (event.type === 'order-triggered') {
      const half = root.querySelector<HTMLElement>(event.actor === 'ai' ? '#enemyHalf' : '#playerHalf');
      if (!half) continue;
      const rect = half.getBoundingClientRect();
      const orderTitle =
        event.order === 'natarcie'
          ? '📯 Natarcie +3!'
          : event.order === 'salwa'
            ? '🏹 Salwa (-2 obr.)!'
            : '⇄ Manewr!';
      spawnBoardFloatBadge(
        root,
        rect.left + Math.min(rect.width * 0.5, 180) - rootBounds.left,
        rect.top + 18 - rootBounds.top,
        orderTitle,
        'float-order',
      );
    }
  }
  if (events.some((e) => e.type === 'unit-died')) {
    animateRowReflow(root, preBoardRects, reduced);
  }
}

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
  let state: BattleView = createBattleView(initialState, 'player');
  let selectedCardUid: string | null = null;
  let selection: PlaySelection | null = null;
  let confirmation: BattleConfirmation | null = null;
  let bribeSelection: BribeSelection | null = null;
  let inspectedHiddenOrder: PlayerId | null = null;
  let pendingTarget: BoardTargetRef | null = null;
  let errorMessage = '';
  let errorTimer: number | null = null;
  let noticeMessage = '';
  let noticeTimer: number | null = null;
  let autoRoundTimer: number | null = null;
  let pendingMedicOriginRect: DOMRect | null = null;
  let logEntries: BattleLogEntry[] = [];
  const mulliganSelected = new Set<string>();
  const carryoverUids = new Set<string>();
  let reconSelectedCardUid: string | null = null;
  let reconRevealedSettled =
    state.phase === 'RECON' && state.reconResult !== null;
  let renderedBoardCardUids: Set<string> | null = null;
  let logOpen = false;
  let mobileHandExpanded = false;

  const setTransientError = (msg: string) => {
    if (errorTimer !== null) {
      window.clearTimeout(errorTimer);
      errorTimer = null;
    }
    errorMessage = msg;
    if (msg) {
      errorTimer = window.setTimeout(() => {
        errorTimer = null;
        if (errorMessage === msg) {
          errorMessage = '';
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
    noticeMessage = msg;
    if (msg) {
      noticeTimer = window.setTimeout(() => {
        noticeTimer = null;
        if (noticeMessage === msg) {
          noticeMessage = '';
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
      bribeSelection,
      inspectedHiddenOrder,
      pendingTarget,
      carryoverUids,
      Boolean(onRematch),
      reconSelectedCardUid,
      reconRevealedSettled,
      noticeMessage,
      mobileHandExpanded,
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
      state = createBattleView(outcome.state, 'player');
      newEntries =
        'log' in outcome
          ? outcome.log
          : battleEventsToLog(dispatchedEvents, state, 'player');
      logEntries = [...logEntries, ...newEntries];
    } else {
      state = createBattleView(outcome, 'player');
    }

    if (dispatchedEvents.some((e) => e.type === 'round-started')) {
      carryoverUids.clear();
      for (const sideId of ['player', 'ai'] as const) {
        for (const r of ['close', 'ranged', 'siege'] as const) {
          for (const card of state.sides[sideId].board[r]) {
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
      reconSelectedCardUid = null;
      reconRevealedSettled = false;
    } else if (state.phase !== 'RECON') {
      reconSelectedCardUid = null;
      reconRevealedSettled = false;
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

    const medicOrigin = pendingMedicOriginRect;
    pendingMedicOriginRect = null;

    selectedCardUid = null;
    selection = null;
    confirmation = null;
    bribeSelection = null;
    inspectedHiddenOrder = null;
    pendingTarget = null;
    mobileHandExpanded = false;
    setTransientError('');
    render();

    if (reconResolvedEvent) {
      animateReconRevealSequence(root, reconResolvedEvent.result);
    }
    if (roundStartedEvent) {
      showRoundStartBanner(root, state, roundStartedEvent.starter);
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
    const autoStep = getAutoRoundEndAction(state);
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
      const latest = getAutoRoundEndAction(state);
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

  const executePendingBoardTarget = (target: BoardTargetRef) => {
    if (state.pendingHiddenOrderActivation?.owner === 'player') {
      if (target.kind === 'card') {
        pendingTarget = null;
        dispatch({
          type: 'RESOLVE_HIDDEN_ORDER',
          actor: 'player',
          targetRow: target.row,
          targetCardUid: target.cardUid,
        });
        return;
      }
      if (target.kind === 'row') {
        pendingTarget = null;
        dispatch({
          type: 'RESOLVE_HIDDEN_ORDER',
          actor: 'player',
          targetRow: target.row,
        });
        return;
      }
    }
    if (state.pendingFortificationRetaliation?.chooser === 'player' && target.kind === 'card') {
      pendingTarget = null;
      dispatch({
        type: 'RESOLVE_FORTIFICATION_RETALIATION',
        actor: 'player',
        targetCardUid: target.cardUid,
      });
      return;
    }
    if (selection?.artillerySourceUid) {
      const sourceCardUid = selection.artillerySourceUid;
      if (target.kind === 'card') {
        const intercepted = state.sides.ai.fortification !== null;
        animateArtilleryShot(root, sourceCardUid, target.cardUid, { intercepted });
        selection = null;
        pendingTarget = null;
        dispatch({
          type: 'FIRE_ARTILLERY',
          actor: 'player',
          sourceCardUid,
          target: 'ai',
          row: target.row,
          cardUid: target.cardUid,
        });
        return;
      }
      if (target.kind === 'fortification') {
        animateArtilleryShot(root, sourceCardUid, null, { directFortification: true });
        selection = null;
        pendingTarget = null;
        dispatch({
          type: 'FIRE_ARTILLERY',
          actor: 'player',
          sourceCardUid,
          target: 'ai',
          targetFortification: true,
        });
        return;
      }
      if (target.kind === 'hidden-order') {
        const intercepted = state.sides.ai.fortification !== null;
        animateArtilleryShot(root, sourceCardUid, null, {
          directHiddenOrder: true,
          intercepted,
        });
        selection = null;
        pendingTarget = null;
        dispatch({
          type: 'FIRE_ARTILLERY',
          actor: 'player',
          sourceCardUid,
          target: 'ai',
          targetHiddenOrder: true,
        });
        return;
      }
    }
    if (selectedCardUid && selection) {
      dispatch(playCardAction(selectedCardUid, selection));
    }
  };
  const handleClick = (event: MouseEvent) => {
    if (!(event.target instanceof Element)) return;
    const control = event.target.closest<HTMLElement>('[data-action]');
    if (!control || !root.contains(control)) {
      let changed = false;
      if (
        selectedCardUid &&
        !event.target.closest('.card-inspect-overlay') &&
        !event.target.closest('.medic-grave-panel') &&
        !event.target.closest('.targeting-bar') &&
        !event.target.closest('.hand-card') &&
        !event.target.closest('.fortification-slot') &&
        !event.target.closest('.hidden-order-slot-wrap')
      ) {
        selectedCardUid = null;
        selection = null;
        changed = true;
      }
      if (
        inspectedHiddenOrder &&
        !event.target.closest('.hidden-order-slot-wrap')
      ) {
        inspectedHiddenOrder = null;
        changed = true;
      }
      if (!mobileHandExpanded && event.target.closest('.hand-viewport')) {
        mobileHandExpanded = true;
        changed = true;
      } else if (
        mobileHandExpanded &&
        !event.target.closest('.hand-viewport') &&
        !event.target.closest('.card-inspect-overlay') &&
        !event.target.closest('.medic-grave-panel') &&
        !event.target.closest('.targeting-bar') &&
        !event.target.closest('.fortification-slot') &&
        !event.target.closest('.hidden-order-slot-wrap')
      ) {
        mobileHandExpanded = false;
        changed = true;
      }
      if (changed) render();
      return;
    }

    switch (control.dataset.action) {
      case 'toggle-mobile-hand':
        mobileHandExpanded = !mobileHandExpanded;
        if (!mobileHandExpanded && selectedCardUid && !selection?.artillerySourceUid) {
          selectedCardUid = null;
          selection = null;
        }
        render();
        return;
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
      case 'cancel-recon-card':
        if (state.phase === 'RECON' && state.reconResult === null) {
          reconSelectedCardUid = null;
          render();
        }
        return;
      case 'confirm-recon':
        if (
          state.phase === 'RECON' &&
          state.reconResult === null &&
          reconSelectedCardUid
        ) {
          const bidUid = reconSelectedCardUid;
          reconSelectedCardUid = null;
          dispatch({
            type: 'SUBMIT_RECON',
            actor: 'player',
            cardUid: bidUid,
          });
        }
        return;
      case 'finish-recon':
        if (state.phase === 'RECON' && state.reconResult !== null) {
          const exitSnapshots = captureReconExitSnapshots(root);
          const returnedToHand = state.reconResult.returnedToHand;
          dispatch({ type: 'FINISH_RECON' });
          animateReconCardsExit(root, exitSnapshots, returnedToHand);
        }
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
      case 'request-exit-menu':
        confirmation = { type: 'exit-menu' };
        render();
        return;
      case 'rematch':
        if (state.phase === 'MATCH_END') onRematch?.();
        return;
      case 'confirm-selection': {
        const confirmed = confirmation;
        if (!confirmed) return;
        confirmation = null;
        if (confirmed.type === 'exit-menu') {
          onExit?.(state);
          return;
        }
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
        selectedCardUid = null;
        selection = null;
        pendingTarget = null;
        mobileHandExpanded = false;
        render();
        return;
      case 'confirm-board-target':
        if (pendingTarget) {
          executePendingBoardTarget(pendingTarget);
          return;
        }
        if (selectedCardUid && selection) {
          dispatch(playCardAction(selectedCardUid, selection));
        }
        return;
      case 'cancel-board-target':
        if (
          state.pendingHiddenOrderActivation?.owner === 'player' ||
          state.pendingFortificationRetaliation?.chooser === 'player'
        ) {
          return;
        }
        selection = null;
        selectedCardUid = null;
        pendingTarget = null;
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
        if (
          control.dataset.cardUid &&
          getArtilleryFireStatus(state, 'player', control.dataset.cardUid)
            .canFire
        ) {
          selection = {
            row: 'siege',
            artillerySourceUid: control.dataset.cardUid,
          };
          render();
        }
        return;
      case 'cancel-artillery':
        selection = null; pendingTarget = null; render(); return;
      case 'choose-artillery-target':
        if (selection?.artillerySourceUid && control.dataset.cardUid && isBattleRow(control.dataset.row)) {
          const ref: BoardTargetRef = {
            kind: 'card',
            side: 'ai',
            row: control.dataset.row,
            cardUid: control.dataset.cardUid,
          };
          if (targetRefKey(pendingTarget) === targetRefKey(ref)) {
            executePendingBoardTarget(ref);
          } else {
            pendingTarget = ref;
            render();
          }
        }
        return;
      case 'choose-artillery-fortification':
        if (selection?.artillerySourceUid && state.sides.ai.fortification) {
          const ref: BoardTargetRef = { kind: 'fortification', side: 'ai' };
          if (targetRefKey(pendingTarget) === targetRefKey(ref)) {
            executePendingBoardTarget(ref);
          } else {
            pendingTarget = ref;
            render();
          }
        }
        return;
      case 'choose-artillery-hidden-order':
        if (selection?.artillerySourceUid && state.sides.ai.hiddenOrder) {
          const ref: BoardTargetRef = { kind: 'hidden-order', side: 'ai' };
          if (targetRefKey(pendingTarget) === targetRefKey(ref)) {
            executePendingBoardTarget(ref);
          } else {
            pendingTarget = ref;
            render();
          }
        }
        return;
      case 'inspect-hidden-order': {
        const side = control.dataset.side;
        if (side === 'player' || side === 'ai') {
          inspectedHiddenOrder = inspectedHiddenOrder === side ? null : side;
          render();
        }
        return;
      }
      case 'choose-hidden-order-row':
        if (
          state.pendingHiddenOrderActivation?.owner === 'player' &&
          isBattleRow(control.dataset.row)
        ) {
          const side: PlayerId = control.dataset.side === 'player' ? 'player' : 'ai';
          const ref: BoardTargetRef = { kind: 'row', side, row: control.dataset.row };
          if (targetRefKey(pendingTarget) === targetRefKey(ref)) {
            executePendingBoardTarget(ref);
          } else {
            pendingTarget = ref;
            render();
          }
        }
        return;
      case 'choose-hidden-order-unit':
        if (
          state.pendingHiddenOrderActivation?.owner === 'player' &&
          isBattleRow(control.dataset.row) &&
          control.dataset.cardUid
        ) {
          const ref: BoardTargetRef = {
            kind: 'card',
            side: 'ai',
            row: control.dataset.row,
            cardUid: control.dataset.cardUid,
          };
          if (targetRefKey(pendingTarget) === targetRefKey(ref)) {
            executePendingBoardTarget(ref);
          } else {
            pendingTarget = ref;
            render();
          }
        }
        return;
      case 'select-bluff': {
        const uid = control.dataset.bluffCardUid ?? control.dataset.cardUid;
        if (!uid) return;
        const card = state.sides.player.hand.find((c) => c.uid === uid);
        if (!card || !canPlayCardAsBluff(state, 'player', card)) return;
        selectedCardUid = uid;
        selection = { row: 'close', playAsBluff: true };
        bribeSelection = null;
        confirmation = null;
        inspectedHiddenOrder = null;
        errorMessage = '';
        render();
        return;
      }
      case 'toggle-bluff-mode': {
        if (!selectedCardUid || !selection) return;
        const card = state.sides.player.hand.find((c) => c.uid === selectedCardUid);
        if (!card) return;
        const nextBluff = !selection.playAsBluff;
        if (nextBluff && !canPlayCardAsBluff(state, 'player', card)) return;
        selection = {
          row: nextBluff ? 'close' : getPlayableRows(cardDefinition(card), state, 'player')[0]!,
          ...(nextBluff ? { playAsBluff: true } : {}),
        };
        render();
        return;
      }
      case 'choose-retaliation-target':
        if (control.dataset.cardUid && state.pendingFortificationRetaliation?.chooser === 'player') {
          const ref: BoardTargetRef = {
            kind: 'card',
            side: state.pendingFortificationRetaliation.targetSide,
            row: state.pendingFortificationRetaliation.row,
            cardUid: control.dataset.cardUid,
          };
          if (targetRefKey(pendingTarget) === targetRefKey(ref)) {
            executePendingBoardTarget(ref);
          } else {
            pendingTarget = ref;
            render();
          }
        }
        return;
      case 'start-bribe':
        if (
          control.dataset.cardUid &&
          isBattleRow(control.dataset.row) &&
          getMercenaryBribeStatus(
            state,
            'player',
            control.dataset.row,
            control.dataset.cardUid,
          ).canBribe
        ) {
          bribeSelection = {
            targetCardUid: control.dataset.cardUid,
            targetRow: control.dataset.row,
          };
          selectedCardUid = null;
          selection = null;
          confirmation = null;
          errorMessage = '';
          render();
        }
        return;
      case 'choose-bribe-discard':
        if (bribeSelection && control.dataset.value) {
          bribeSelection = {
            ...bribeSelection,
            discardCardUid: control.dataset.value,
          };
          render();
        }
        return;
      case 'confirm-bribe':
        if (bribeSelection?.discardCardUid) {
          const pendingBribe = bribeSelection;
          bribeSelection = null;
          dispatch({
            type: 'BRIBE_MERCENARY',
            actor: 'player',
            target: 'ai',
            row: pendingBribe.targetRow,
            cardUid: pendingBribe.targetCardUid,
            discardCardUid: pendingBribe.discardCardUid!,
          });
        }
        return;
      case 'cancel-bribe':
        bribeSelection = null;
        render();
        return;
      case 'select-card':
        if (state.phase === 'RECON' && state.reconResult === null) {
          const uid = control.dataset.cardUid ?? null;
          if (!uid) return;
          mobileHandExpanded = true;
          if (reconSelectedCardUid === uid) {
            reconSelectedCardUid = null;
            render();
            return;
          }
          const cardRect = control.getBoundingClientRect();
          reconSelectedCardUid = uid;
          render();
          animateReconCardFromHand(root, cardRect);
          return;
        }
        if (
          state.phase !== 'PLAYER_TURN' ||
          state.activePlayer !== 'player' ||
          state.sides.player.passed ||
          state.pendingHiddenOrderActivation !== null ||
          state.pendingFortificationRetaliation !== null
        ) {
          if (!mobileHandExpanded) {
            mobileHandExpanded = true;
            render();
          }
          return;
        }
        mobileHandExpanded = true;
        if (bribeSelection && control.dataset.cardUid) {
          bribeSelection = {
            ...bribeSelection,
            discardCardUid: control.dataset.cardUid,
          };
          render();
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
            row: getPlayableRows(definition, state, 'player')[0]!,
            ...(hasVolleyModeChoice(definition) ? { volleyMode: 'split' } : {}),
          };
        } else {
          selection = null;
        }
        inspectedHiddenOrder = null;
        errorMessage = '';
        render();
        return;
      case 'choose-row':
        if (selection && isBattleRow(control.dataset.value)) {
          selection = {
            ...selection,
            row: control.dataset.value,
            targetCardUid: undefined,
            targetCardUids: undefined,
            spendFireBoost:
              control.dataset.value === 'close'
                ? selection.spendFireBoost
                : false,
          };
          render();
        }
        return;
      case 'choose-volley-mode':
        if (
          selection &&
          (control.dataset.value === 'split' ||
            control.dataset.value === 'single')
        ) {
          selection = {
            ...selection,
            volleyMode: control.dataset.value,
            targetCardUid: undefined,
            targetCardUids: undefined,
          };
          render();
        }
        return;
      case 'choose-medic-revive':
        if (selectedCardUid && selection && control.dataset.cardUid) {
          pendingMedicOriginRect = control.getBoundingClientRect();
          const nextSelection: PlaySelection = {
            ...selection,
            targetCardUid: control.dataset.cardUid,
          };
          const medicCard = state.sides.player.hand.find(
            (card) => card.uid === selectedCardUid,
          );
          const medicDef = medicCard ? cardDefinition(medicCard) : undefined;
          const salwaTargets =
            medicDef &&
            doesPlayTriggerSalwa(state, 'player', medicDef, nextSelection.row)
              ? getCardTargetCandidates(state, 'player', medicDef, {
                  salwa: true,
                })
              : [];
          if (salwaTargets.length > 1 && !nextSelection.salwaTargetUid) {
            selection = nextSelection;
            setTransientError('');
            render();
            return;
          }
          dispatch(playCardAction(selectedCardUid, nextSelection));
        }
        return;
      case 'choose-target':
        if (selection && control.dataset.value) {
          const selectedInstance = state.sides.player.hand.find(
            (instance) => instance.uid === selectedCardUid,
          );
          const selectedDef = selectedInstance
            ? cardDefinition(selectedInstance)
            : undefined;
          if (
            selectedInstance &&
            selectedDef &&
            isMultiTargetCard(selectedDef, selection.volleyMode)
          ) {
            const selectedTargets = selection.targetCardUids ?? [];
            const alreadySelected = selectedTargets.includes(
              control.dataset.value,
            );
            const isDamageMulti =
              selectedDef.ability === 'volley_2' ||
              selectedDef.ability === 'sp_barb_ambush' ||
              selectedDef.ability === 'traitor_br';
            if (isDamageMulti) {
              const allTargets = getCardTargetCandidates(
                state,
                'player',
                selectedDef,
                { row: selection.row },
              );
              const maxTargets = Math.min(2, allTargets.length);
              if (alreadySelected) {
                if (
                  selectedTargets.length >= maxTargets &&
                  selectedTargets.at(-1) === control.dataset.value &&
                  selectedCardUid &&
                  isPlaySelectionComplete(
                    state,
                    'player',
                    selectedCardUid,
                    selection,
                  )
                ) {
                  dispatch(playCardAction(selectedCardUid, selection));
                  return;
                }
                return;
              }
              if (selectedTargets.length < maxTargets) {
                selection = {
                  ...selection,
                  targetCardUids: [...selectedTargets, control.dataset.value],
                };
              }
            } else {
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
            }
          } else {
            const clickedSame = selection.targetCardUid === control.dataset.value;
            const nextSelection: PlaySelection = {
              ...selection,
              targetCardUid: control.dataset.value,
              targetPosition: undefined,
            };
            if (
              clickedSame &&
              selectedCardUid &&
              isPlaySelectionComplete(
                state,
                'player',
                selectedCardUid,
                nextSelection,
              )
            ) {
              dispatch(playCardAction(selectedCardUid, nextSelection));
              return;
            }
            selection = nextSelection;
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
          const clickedSame = selection.salwaTargetUid === control.dataset.value;
          const nextSelection: PlaySelection = {
            ...selection,
            salwaTargetUid: control.dataset.value,
          };
          if (
            clickedSame &&
            selectedCardUid &&
            isPlaySelectionComplete(
              state,
              'player',
              selectedCardUid,
              nextSelection,
            )
          ) {
            dispatch(playCardAction(selectedCardUid, nextSelection));
            return;
          }
          selection = nextSelection;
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
          getPlayableRows(cardDefinition(selectedCard)).includes(row)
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
    if (!getPlayableRows(definition).includes(row)) {
      errorMessage = 'Ta karta nie może być zagrana w wybranym rzędzie.';
      render();
      return;
    }

    const dropSelection: PlaySelection = { row };
    selectedCardUid = cardUid;
    selection = dropSelection;
    errorMessage = '';
    const hasPendingTargets =
      getCardTargetCandidates(state, 'player', definition).length > 0;
    if (
      !hasPendingTargets &&
      isPlaySelectionComplete(state, 'player', cardUid, dropSelection)
    ) {
      dispatch(playCardAction(cardUid, dropSelection));
      return;
    }
    render();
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
  scheduleAutoRoundAdvance();

  return {
    update(nextState) {
      clearAutoRoundTimer();
      state = createBattleView(nextState, 'player');
      selectedCardUid = null;
      selection = null;
      bribeSelection = null;
      inspectedHiddenOrder = null;
      errorMessage = '';
      render();
      scheduleAutoRoundAdvance();
    },
    applyOutcome(outcome, action) {
      if (action?.type === 'FIRE_ARTILLERY' && action.actor === 'ai') {
        const intercepted = state.sides.player.fortification !== null && !action.targetFortification;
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
