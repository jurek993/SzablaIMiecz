import { canUseLeader } from '../../game/battle';
import type { BattleRow, CardInstance, PlayerId } from '../../game/battle';
import {
  describeArtilleryShotPreview,
  getArtilleryFireStatus,
  getFortificationPlayBlockReason,
  getHiddenOrderPlayBlockReason,
  getMedicGraveEntries,
  getMercenaryBribeStatus,
  getMercenaryPlayBlockReason,
} from '../../game/battle-queries';
import type { BattleView } from '../../game/battle-view';
import {
  getMoraleInfo,
  scoreBattleCard,
  scoreBattleRow,
  scoreBattleSide,
} from '../../game/scoring';
import { getOptionalGraphicUrl } from '../artwork';
import {
  TARGET_CROSSHAIR_SVG,
  type BoardTargetingContext,
} from '../battle-targeting';
import {
  artilleryButtonTitle,
  cardDefinition,
  cardDefinitions,
  escapeHtml,
  factionDefinitions,
  factionDetails,
  fireFlameSvg,
  getLeaderPortraitUrl,
  rowName,
  rows,
} from './helpers';

export function cardMarkup(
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

export function fortificationSlotMarkup(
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

export function fortificationDomeMarkup(state: BattleView, player: PlayerId): string {
  if (!state.sides[player].fortification) return '';
  return `<svg class="fortification-dome" data-side="${player}" viewBox="0 0 1000 320" preserveAspectRatio="none" aria-hidden="true">
    <path class="fort-dome-arc" d="M 10,308 Q 500,12 990,308" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/>
    <path class="fort-dome-glow" d="M 10,308 Q 500,12 990,308" fill="none" stroke="currentColor" stroke-width="6" vector-effect="non-scaling-stroke"/>
  </svg>`;
}

export function hiddenOrderSlotMarkup(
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

export function targetingBarMarkup(targeting: BoardTargetingContext): string {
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

export function medicGraveOverlayMarkup(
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

export function laneMarkup(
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

export function gemsMarkup(count: number, player: PlayerId): string {
  return `<div class="gems" id="${player === 'player' ? 'playerGems' : 'enemyGems'}" aria-label="${escapeHtml(count)} klejnoty">${[0, 1]
    .map(
      (index) =>
        `<span class="gem${count <= index ? ' lost' : ''}"></span>`,
    )
    .join('')}</div>`;
}

export function sideHeaderMarkup(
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

