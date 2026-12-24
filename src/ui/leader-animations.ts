import { FACTION_DEFINITIONS } from '../content/factions';
import type { BattleEvent, BattleRow, PlayerId } from '../game/battle';

export const LEADER_BANNER_DURATION_MS = 820;
export const LEADER_REDUCED_DURATION_MS = 680;
export const LEADER_SEQUENCE_DURATION_MS = 880;

export type LeaderVisualKind =
  | 'horn-hussar'
  | 'weather-breach'
  | 'spy-slashes'
  | 'horn-musketeers'
  | 'horn-tercio'
  | 'frost-volley'
  | 'horn-bombards'
  | 'artillery-barrage'
  | 'raid-cleave'
  | 'ambush-arrow'
  | 'burning-battery'
  | 'poison-daggers'
  | 'carpathian-fog'
  | 'steppe-raid'
  | 'rhine-march'
  | 'breda-siege'
  | 'divan-reform';

export type LeaderPalette =
  | 'gold-crimson'
  | 'gold-dawn'
  | 'purple-crimson'
  | 'royal-blue-gold'
  | 'gold-iron'
  | 'ice-steel'
  | 'amber-gold'
  | 'amber-smoke'
  | 'crimson-iron'
  | 'amber-crimson'
  | 'amber-fire'
  | 'venom-crimson'
  | 'silver-crimson';

export type LeaderAttackStyle =
  | 'slash-intrigue'
  | 'slash-poison'
  | 'slash-cleave'
  | 'musket-volley'
  | 'artillery-heavy'
  | 'ambush-arrow';

export interface LeaderAnimationProfile {
  readonly leaderId: string;
  readonly factionId: string;
  readonly emblem: string;
  readonly commanderName: string;
  readonly abilityName: string;
  readonly fullTitle: string;
  readonly visualKind: LeaderVisualKind;
  readonly palette: LeaderPalette;
  readonly ownerRows: readonly BattleRow[];
  readonly weatherScope: 'all' | 'close' | 'ranged' | 'siege' | null;
  readonly weatherMode: 'clear-all' | 'clear-rain' | 'apply-frost' | 'apply-fog' | null;
  readonly attackStyle: LeaderAttackStyle | null;
  readonly hasCardDrawFlash: boolean;
  readonly bannerDurationMs: number;
  readonly sequenceDurationMs: number;
}

interface LeaderProfileSpec {
  readonly visualKind: LeaderVisualKind;
  readonly palette: LeaderPalette;
  readonly ownerRows: readonly BattleRow[];
  readonly weatherScope: 'all' | 'close' | 'ranged' | 'siege' | null;
  readonly weatherMode: 'clear-all' | 'clear-rain' | 'apply-frost' | 'apply-fog' | null;
  readonly attackStyle: LeaderAttackStyle | null;
  readonly hasCardDrawFlash: boolean;
}

const LEADER_PROFILE_SPECS: Readonly<Record<string, LeaderProfileSpec>> = {
  pl_l1: {
    visualKind: 'horn-hussar',
    palette: 'gold-crimson',
    ownerRows: ['close'],
    weatherScope: null,
    weatherMode: null,
    attackStyle: null,
    hasCardDrawFlash: false,
  },
  pl_l2: {
    visualKind: 'weather-breach',
    palette: 'gold-dawn',
    ownerRows: ['close'],
    weatherScope: 'all',
    weatherMode: 'clear-all',
    attackStyle: null,
    hasCardDrawFlash: false,
  },
  fr_l1: {
    visualKind: 'spy-slashes',
    palette: 'purple-crimson',
    ownerRows: [],
    weatherScope: null,
    weatherMode: null,
    attackStyle: 'slash-intrigue',
    hasCardDrawFlash: true,
  },
  fr_l2: {
    visualKind: 'horn-musketeers',
    palette: 'royal-blue-gold',
    ownerRows: ['ranged'],
    weatherScope: null,
    weatherMode: null,
    attackStyle: null,
    hasCardDrawFlash: false,
  },
  es_l1: {
    visualKind: 'horn-tercio',
    palette: 'gold-iron',
    ownerRows: ['ranged'],
    weatherScope: null,
    weatherMode: null,
    attackStyle: null,
    hasCardDrawFlash: false,
  },
  es_l2: {
    visualKind: 'frost-volley',
    palette: 'ice-steel',
    ownerRows: [],
    weatherScope: 'close',
    weatherMode: 'apply-frost',
    attackStyle: 'musket-volley',
    hasCardDrawFlash: false,
  },
  os_l1: {
    visualKind: 'horn-bombards',
    palette: 'amber-gold',
    ownerRows: ['siege'],
    weatherScope: null,
    weatherMode: null,
    attackStyle: null,
    hasCardDrawFlash: false,
  },
  os_l2: {
    visualKind: 'artillery-barrage',
    palette: 'amber-smoke',
    ownerRows: [],
    weatherScope: 'siege',
    weatherMode: 'clear-rain',
    attackStyle: 'artillery-heavy',
    hasCardDrawFlash: false,
  },
  pl_l3: {
    visualKind: 'steppe-raid',
    palette: 'gold-crimson',
    ownerRows: ['ranged'],
    weatherScope: null,
    weatherMode: null,
    attackStyle: 'ambush-arrow',
    hasCardDrawFlash: false,
  },
  fr_l3: {
    visualKind: 'rhine-march',
    palette: 'royal-blue-gold',
    ownerRows: ['ranged'],
    weatherScope: 'all',
    weatherMode: 'clear-all',
    attackStyle: null,
    hasCardDrawFlash: false,
  },
  es_l3: {
    visualKind: 'breda-siege',
    palette: 'gold-iron',
    ownerRows: ['siege'],
    weatherScope: 'siege',
    weatherMode: 'clear-rain',
    attackStyle: null,
    hasCardDrawFlash: false,
  },
  os_l3: {
    visualKind: 'divan-reform',
    palette: 'amber-gold',
    ownerRows: ['close'],
    weatherScope: null,
    weatherMode: null,
    attackStyle: null,
    hasCardDrawFlash: true,
  },
  br_l1: {
    visualKind: 'raid-cleave',
    palette: 'crimson-iron',
    ownerRows: ['close'],
    weatherScope: null,
    weatherMode: null,
    attackStyle: 'slash-cleave',
    hasCardDrawFlash: false,
  },
  br_l2: {
    visualKind: 'ambush-arrow',
    palette: 'amber-crimson',
    ownerRows: ['ranged'],
    weatherScope: null,
    weatherMode: null,
    attackStyle: 'ambush-arrow',
    hasCardDrawFlash: false,
  },
  br_l3: {
    visualKind: 'burning-battery',
    palette: 'amber-fire',
    ownerRows: ['siege'],
    weatherScope: 'siege',
    weatherMode: 'clear-rain',
    attackStyle: null,
    hasCardDrawFlash: false,
  },
  br_l4: {
    visualKind: 'poison-daggers',
    palette: 'venom-crimson',
    ownerRows: [],
    weatherScope: null,
    weatherMode: null,
    attackStyle: 'slash-poison',
    hasCardDrawFlash: true,
  },
  br_l5: {
    visualKind: 'carpathian-fog',
    palette: 'silver-crimson',
    ownerRows: ['close', 'ranged', 'siege'],
    weatherScope: 'ranged',
    weatherMode: 'apply-fog',
    attackStyle: null,
    hasCardDrawFlash: false,
  },
};

function splitCommanderTitle(fullTitle: string): {
  commanderName: string;
  abilityName: string;
} {
  const separator = ' — ';
  const separatorIndex = fullTitle.indexOf(separator);
  if (separatorIndex < 0) {
    return { commanderName: fullTitle, abilityName: '' };
  }
  return {
    commanderName: fullTitle.slice(0, separatorIndex),
    abilityName: fullTitle.slice(separatorIndex + separator.length),
  };
}

function buildLeaderAnimationProfiles(): Readonly<
  Record<string, LeaderAnimationProfile>
> {
  const profiles: Record<string, LeaderAnimationProfile> = {};
  for (const faction of FACTION_DEFINITIONS) {
    for (const leader of faction.leaders) {
      const spec = LEADER_PROFILE_SPECS[leader.id];
      if (!spec) continue;
      const { commanderName, abilityName } = splitCommanderTitle(leader.name);
      profiles[leader.id] = {
        leaderId: leader.id,
        factionId: faction.id,
        emblem: faction.emblem,
        commanderName,
        abilityName,
        fullTitle: leader.name,
        visualKind: spec.visualKind,
        palette: spec.palette,
        ownerRows: spec.ownerRows,
        weatherScope: spec.weatherScope,
        weatherMode: spec.weatherMode,
        attackStyle: spec.attackStyle,
        hasCardDrawFlash: spec.hasCardDrawFlash,
        bannerDurationMs: LEADER_BANNER_DURATION_MS,
        sequenceDurationMs: LEADER_SEQUENCE_DURATION_MS,
      };
    }
  }
  return profiles;
}

export const LEADER_ANIMATION_PROFILES: Readonly<
  Record<string, LeaderAnimationProfile>
> = buildLeaderAnimationProfiles();

export function getLeaderAnimationProfile(
  leaderId: string,
): LeaderAnimationProfile | undefined {
  return Object.prototype.hasOwnProperty.call(LEADER_ANIMATION_PROFILES, leaderId)
    ? LEADER_ANIMATION_PROFILES[leaderId]
    : undefined;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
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

function escapeSelectorAttr(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, '\\$&');
}

function isReducedMotionPreferred(): boolean {
  if (typeof globalThis.matchMedia !== 'function') return false;
  return globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const TEMP_HIGHLIGHT_CLASSES = [
  'leader-lane-highlight',
  'leader-lane-frost-highlight',
  'leader-target-highlight',
  'leader-target-damage-highlight',
  'leader-unit-breach-flash',
  'leader-drawn-card-flash',
] as const;

export function clearActiveLeaderAnimations(root: HTMLElement): void {
  root
    .querySelectorAll('.leader-banner, .leader-fx-layer, .battle-action-toast')
    .forEach((node) => node.remove());
  const selector = TEMP_HIGHLIGHT_CLASSES.map((cls) => `.${cls}`).join(', ');
  root.querySelectorAll(selector).forEach((el) => {
    el.classList.remove(...TEMP_HIGHLIGHT_CLASSES);
  });
}

interface ResolvedImpactTarget {
  readonly kind: 'unit' | 'fortification';
  readonly x: number;
  readonly y: number;
  readonly element: HTMLElement | null;
}

function resolveImpactTargets(
  root: HTMLElement,
  layerBounds: DOMRect,
  actor: PlayerId,
  events: readonly BattleEvent[],
  preBoardRects?: ReadonlyMap<string, DOMRect>,
): ResolvedImpactTarget[] {
  const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
  const opponentHalf = root.querySelector<HTMLElement>(
    opponent === 'ai' ? '#enemyHalf' : '#playerHalf',
  );
  const fortSlot =
    opponentHalf?.querySelector<HTMLElement>('.fortification-slot') ??
    root.querySelector<HTMLElement>(`.fortification-slot[data-side="${opponent}"]`);
  const fortDome = opponentHalf?.querySelector<HTMLElement>('.fortification-dome') ?? null;

  const targets: ResolvedImpactTarget[] = [];
  let fortHitIndex = 0;

  for (const event of events) {
    if (
      event.type === 'fortification-damaged' &&
      event.actor === actor &&
      event.target === opponent &&
      event.intercepted
    ) {
      const anchor = fortSlot ?? fortDome ?? opponentHalf;
      if (!anchor) continue;
      const rect = anchor.getBoundingClientRect();
      const horizontalOffset = fortHitIndex === 0 ? 0 : fortHitIndex % 2 === 1 ? 18 : -18;
      fortHitIndex += 1;
      targets.push({
        kind: 'fortification',
        x: rect.left + rect.width / 2 - layerBounds.left + horizontalOffset,
        y: rect.top + rect.height / 2 - layerBounds.top,
        element: fortSlot ?? anchor,
      });
    } else if (
      event.type === 'damage-applied' &&
      event.actor === actor &&
      event.target === opponent
    ) {
      const cardEl = root.querySelector<HTMLElement>(
        `.board-card[data-card-uid="${escapeSelectorAttr(event.cardUid)}"]`,
      );
      const rect = cardEl?.getBoundingClientRect() ?? preBoardRects?.get(event.cardUid);
      if (!rect) continue;
      targets.push({
        kind: 'unit',
        x: rect.left + rect.width / 2 - layerBounds.left,
        y: rect.top + rect.height / 2 - layerBounds.top,
        element: cardEl,
      });
    }
  }

  return targets;
}

function resolveActorLaunchPoint(
  root: HTMLElement,
  layerBounds: DOMRect,
  actor: PlayerId,
  preferredRow: BattleRow,
): { x: number; y: number } {
  const lane = root.querySelector<HTMLElement>(
    `.lane[data-side="${actor}"][data-row="${preferredRow}"]`,
  );
  if (lane) {
    const rect = lane.getBoundingClientRect();
    return {
      x: rect.left + rect.width * 0.42 - layerBounds.left,
      y: rect.top + rect.height / 2 - layerBounds.top,
    };
  }
  const half = root.querySelector<HTMLElement>(
    actor === 'ai' ? '#enemyHalf' : '#playerHalf',
  );
  if (half) {
    const rect = half.getBoundingClientRect();
    return {
      x: rect.left + rect.width * 0.42 - layerBounds.left,
      y: rect.top + rect.height / 2 - layerBounds.top,
    };
  }
  return {
    x: layerBounds.width * 0.45,
    y: actor === 'player' ? layerBounds.height * 0.78 : layerBounds.height * 0.22,
  };
}

function positionOverRect(
  el: HTMLElement,
  rect: DOMRect,
  layerBounds: DOMRect,
): void {
  el.style.left = `${rect.left - layerBounds.left}px`;
  el.style.top = `${rect.top - layerBounds.top}px`;
  el.style.width = `${rect.width}px`;
  el.style.height = `${rect.height}px`;
}

function spawnHornEffects(
  doc: Document,
  layer: HTMLElement,
  laneRect: DOMRect,
  layerBounds: DOMRect,
  profile: LeaderAnimationProfile,
  actor: PlayerId,
): void {
  const wrap = doc.createElement('div');
  wrap.className = `leader-lane-fx leader-horn-fx palette-${profile.palette} kind-${profile.visualKind}`;
  wrap.dataset.actor = actor;
  positionOverRect(wrap, laneRect, layerBounds);

  const beam = doc.createElement('span');
  beam.className = `leader-row-beam palette-${profile.palette}`;
  wrap.append(beam);

  for (let i = 0; i < 3; i += 1) {
    const ring = doc.createElement('span');
    ring.className = `leader-horn-ring ring-${i + 1}`;
    wrap.append(ring);
  }

  if (profile.visualKind === 'horn-hussar') {
    const wings = doc.createElement('div');
    wings.className = 'leader-hussar-charge';
    wings.innerHTML = `<svg class="leader-hussar-wings-svg" viewBox="0 0 240 84" aria-hidden="true">
      <path class="hussar-wing left" d="M104,72 C76,58 52,34 42,6 C62,14 82,28 96,48 M94,74 C66,64 38,44 22,18 C46,24 68,38 86,56 M84,76 C56,70 28,56 8,36 C32,40 56,50 76,64"/>
      <path class="hussar-wing right" d="M136,72 C164,58 188,34 198,6 C178,14 158,28 144,48 M146,74 C174,64 202,44 218,18 C194,24 172,38 154,56 M156,76 C184,70 212,56 232,36 C208,40 184,50 164,64"/>
      <path class="hussar-lance" d="M120,76 L120,10 M112,24 L120,8 L128,24"/>
    </svg><span class="leader-charge-chevrons"></span>`;
    wrap.append(wings);
  } else if (profile.visualKind === 'horn-musketeers') {
    for (let i = 0; i < 3; i += 1) {
      const glint = doc.createElement('span');
      glint.className = `leader-rapier-glint glint-${i + 1}`;
      wrap.append(glint);
    }
  } else if (profile.visualKind === 'horn-tercio') {
    for (let i = 0; i < 4; i += 1) {
      const flash = doc.createElement('span');
      flash.className = `leader-tercio-flash volley-${i + 1}`;
      wrap.append(flash);
    }
  } else if (profile.visualKind === 'horn-bombards') {
    const shock = doc.createElement('span');
    shock.className = 'leader-bombard-concussion';
    wrap.append(shock);
  }

  layer.append(wrap);
}

function spawnSlashEffect(
  doc: Document,
  layer: HTMLElement,
  target: ResolvedImpactTarget,
  style: 'slash-intrigue' | 'slash-poison' | 'slash-cleave',
  index: number,
): void {
  const slash = doc.createElement('div');
  slash.className = `leader-slash-fx ${style}`;
  slash.dataset.hitTarget = target.kind;
  slash.style.left = `${target.x}px`;
  slash.style.top = `${target.y}px`;
  slash.style.setProperty('--hit-delay', `${60 + index * 95}ms`);

  if (style === 'slash-poison') {
    slash.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true">
      <path class="slash-blade primary" d="M14,18 Q52,48 88,84"/>
      <path class="slash-blade secondary" d="M86,16 Q48,48 12,84"/>
      <circle class="poison-drop d1" cx="50" cy="50" r="4"/>
      <circle class="poison-drop d2" cx="34" cy="64" r="2.8"/>
      <circle class="poison-drop d3" cx="67" cy="36" r="2.8"/>
    </svg>`;
  } else if (style === 'slash-cleave') {
    slash.innerHTML = `<svg viewBox="0 0 110 110" aria-hidden="true">
      <path class="slash-blade cleave-arc" d="M12,24 C44,36 74,64 96,92"/>
      <path class="slash-blade cleave-edge" d="M18,16 C52,30 82,58 100,88"/>
    </svg>`;
  } else {
    slash.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true">
      <path class="slash-blade primary" d="M12,78 Q48,44 88,14"/>
      <path class="slash-blade secondary" d="M22,88 Q56,56 92,26"/>
    </svg>`;
  }

  if (target.kind === 'fortification') {
    const deflect = doc.createElement('span');
    deflect.className = 'leader-fort-deflect-ring';
    slash.append(deflect);
  }

  layer.append(slash);
}

function spawnProjectileStrike(
  doc: Document,
  layer: HTMLElement,
  origin: { x: number; y: number },
  target: ResolvedImpactTarget,
  mode: 'musket-volley' | 'artillery-heavy' | 'ambush-arrow',
  index: number,
): void {
  const offsetOriginX = origin.x + (index === 0 ? -16 : 16);
  const dx = target.x - offsetOriginX;
  const dy = target.y - origin.y;
  const length = Math.max(24, Math.hypot(dx, dy));
  const angle = Math.atan2(dy, dx);
  const delayMs = mode === 'artillery-heavy' ? 50 + index * 80 : 85 + index * 85;

  if (mode === 'musket-volley') {
    const muzzle = doc.createElement('span');
    muzzle.className = 'leader-muzzle-burst';
    muzzle.style.left = `${offsetOriginX}px`;
    muzzle.style.top = `${origin.y}px`;
    muzzle.style.setProperty('--hit-delay', `${delayMs}ms`);
    layer.append(muzzle);

    const streak = doc.createElement('span');
    streak.className = 'leader-musket-streak';
    streak.dataset.hitTarget = target.kind;
    streak.style.left = `${offsetOriginX}px`;
    streak.style.top = `${origin.y}px`;
    streak.style.width = `${length}px`;
    streak.style.setProperty('--streak-angle', `${angle}rad`);
    streak.style.setProperty('--hit-delay', `${delayMs}ms`);
    layer.append(streak);

    const spark = doc.createElement('span');
    spark.className =
      target.kind === 'fortification'
        ? 'leader-impact-sparks is-fort-deflect'
        : 'leader-impact-sparks';
    spark.dataset.hitTarget = target.kind;
    spark.style.left = `${target.x}px`;
    spark.style.top = `${target.y}px`;
    spark.style.setProperty('--hit-delay', `${delayMs + 110}ms`);
    layer.append(spark);
    return;
  }

  if (mode === 'ambush-arrow') {
    const arrow = doc.createElement('div');
    arrow.className = 'leader-arrow-streak';
    arrow.dataset.hitTarget = target.kind;
    arrow.style.left = `${origin.x}px`;
    arrow.style.top = `${origin.y}px`;
    arrow.style.width = `${length}px`;
    arrow.style.setProperty('--streak-angle', `${angle}rad`);
    arrow.style.setProperty('--hit-delay', `${delayMs}ms`);
    arrow.innerHTML = `<svg class="leader-arrow-head" viewBox="0 0 28 14" aria-hidden="true"><path d="M2,7 L24,7 M15,2 L25,7 L15,12"/></svg>`;
    layer.append(arrow);

    const spark = doc.createElement('span');
    spark.className =
      target.kind === 'fortification'
        ? 'leader-impact-sparks is-fort-deflect'
        : 'leader-impact-sparks is-arrow-hit';
    spark.dataset.hitTarget = target.kind;
    spark.style.left = `${target.x}px`;
    spark.style.top = `${target.y}px`;
    spark.style.setProperty('--hit-delay', `${delayMs + 120}ms`);
    layer.append(spark);
    return;
  }

  // Heavy artillery strike (Kara Mustafa — os_l2)
  const shell = doc.createElement('span');
  shell.className = 'leader-artillery-arc';
  shell.dataset.hitTarget = target.kind;
  shell.style.left = `${offsetOriginX}px`;
  shell.style.top = `${origin.y}px`;
  shell.style.width = `${length}px`;
  shell.style.setProperty('--streak-angle', `${angle}rad`);
  shell.style.setProperty('--hit-delay', `${delayMs}ms`);
  layer.append(shell);

  const blast = doc.createElement('span');
  blast.className = 'leader-artillery-flash';
  blast.dataset.hitTarget = target.kind;
  blast.style.left = `${target.x}px`;
  blast.style.top = `${target.y}px`;
  blast.style.setProperty('--hit-delay', `${delayMs + 85}ms`);
  layer.append(blast);

  const puff = doc.createElement('span');
  puff.className =
    target.kind === 'fortification'
      ? 'artillery-impact-puff leader-artillery-puff fort-dome-deflect'
      : 'artillery-impact-puff leader-artillery-puff';
  puff.dataset.hitTarget = target.kind;
  puff.style.left = `${target.x}px`;
  puff.style.top = `${target.y}px`;
  puff.style.setProperty('--hit-delay', `${delayMs + 95}ms`);
  layer.append(puff);
}

function spawnCardDrawFlash(
  doc: Document,
  root: HTMLElement,
  layer: HTMLElement,
  layerBounds: DOMRect,
  actor: PlayerId,
  palette: LeaderPalette,
  events: readonly BattleEvent[],
  cleanupElements: HTMLElement[],
  reduced: boolean,
): void {
  const drawEvent = events.find(
    (e): e is Extract<BattleEvent, { type: 'cards-drawn' }> =>
      e.type === 'cards-drawn' && e.actor === actor,
  );
  if (!drawEvent) return;

  for (const uid of drawEvent.cardUids) {
    const handCard = root.querySelector<HTMLElement>(
      `#playerHand [data-card-uid="${escapeSelectorAttr(uid)}"]`,
    );
    if (handCard) {
      handCard.classList.add('leader-drawn-card-flash');
      cleanupElements.push(handCard);
    }
  }

  if (reduced) return;

  const gleam = doc.createElement('div');
  gleam.className = `leader-draw-flash palette-${palette}`;
  gleam.dataset.actor = actor;
  gleam.style.left = `${layerBounds.width * 0.5}px`;
  gleam.style.top =
    actor === 'player'
      ? `${Math.max(24, layerBounds.height - 26)}px`
      : '26px';
  gleam.innerHTML = `<span class="leader-draw-card-glyph" aria-hidden="true">+1 🃏</span>`;
  layer.append(gleam);
}

function spawnBoostedUnitFlashes(
  doc: Document,
  root: HTMLElement,
  layer: HTMLElement,
  layerBounds: DOMRect,
  actor: PlayerId,
  profile: LeaderAnimationProfile,
  events: readonly BattleEvent[],
  cleanupElements: HTMLElement[],
  reduced: boolean,
): void {
  const boostEvents = events.filter(
    (e): e is Extract<BattleEvent, { type: 'card-boosted' }> =>
      e.type === 'card-boosted' && e.actor === actor,
  );
  boostEvents.forEach((boostEvent, idx) => {
    const cardEl = root.querySelector<HTMLElement>(
      `.board-card[data-card-uid="${escapeSelectorAttr(boostEvent.cardUid)}"]`,
    );
    if (!cardEl) return;
    cardEl.classList.add(
      reduced ? 'leader-target-highlight' : 'leader-unit-breach-flash',
    );
    cleanupElements.push(cardEl);

    if (reduced) return;

    const rect = cardEl.getBoundingClientRect();
    const flash = doc.createElement('span');
    flash.className = `leader-unit-flash palette-${profile.palette} kind-${profile.visualKind}`;
    flash.style.left = `${rect.left + rect.width / 2 - layerBounds.left}px`;
    flash.style.top = `${rect.top + rect.height / 2 - layerBounds.top}px`;
    flash.style.setProperty('--hit-delay', `${55 + idx * 70}ms`);
    layer.append(flash);
  });
}

export function animateLeaderEvents(
  root: HTMLElement,
  events: readonly BattleEvent[],
  preBoardRects?: ReadonlyMap<string, DOMRect>,
): void {
  const leaderEvent = events.find(
    (event): event is Extract<BattleEvent, { type: 'leader-used' }> =>
      event.type === 'leader-used',
  );
  if (!leaderEvent) return;

  const profile = getLeaderAnimationProfile(leaderEvent.leaderId);
  if (!profile) return;

  const battlefield = root.querySelector<HTMLElement>('.battlefield');
  if (!battlefield) return;

  const doc = root.ownerDocument ?? globalThis.document;
  const reduced = isReducedMotionPreferred();
  const actor = leaderEvent.actor;

  // Replace any prior toast or active commander banner/fx so banners never overlap
  clearActiveLeaderAnimations(root);

  const rootBounds = root.getBoundingClientRect();
  const bfBounds = battlefield.getBoundingClientRect();

  // 1. Heraldic Commander Banner (<= 850 ms)
  const banner = doc.createElement('div');
  banner.className = [
    'leader-banner',
    `leader-actor-${actor}`,
    `leader-faction-${profile.factionId}`,
    `palette-${profile.palette}`,
    reduced ? 'is-reduced-motion' : '',
  ]
    .filter(Boolean)
    .join(' ');
  banner.dataset.leaderId = profile.leaderId;
  banner.dataset.factionId = profile.factionId;
  banner.dataset.actor = actor;
  banner.setAttribute('aria-hidden', 'true');
  banner.style.left = `${bfBounds.left + bfBounds.width / 2 - rootBounds.left}px`;
  banner.style.top = `${bfBounds.top + bfBounds.height / 2 - rootBounds.top}px`;
  banner.style.maxWidth = `${Math.max(220, bfBounds.width - 16)}px`;

  const copyMarkup = profile.abilityName
    ? `<strong class="leader-banner-name">${escapeHtml(profile.commanderName)}</strong><span class="leader-banner-sep"> — </span><em class="leader-banner-ability">${escapeHtml(profile.abilityName)}</em>`
    : `<strong class="leader-banner-name">${escapeHtml(profile.fullTitle)}</strong>`;
  banner.innerHTML = `<span class="leader-banner-crest">${escapeHtml(profile.emblem)}</span> <span class="leader-banner-copy">${copyMarkup}</span>`;
  root.append(banner);

  const bannerDuration = reduced
    ? LEADER_REDUCED_DURATION_MS
    : profile.bannerDurationMs;
  globalThis.setTimeout(() => {
    banner.remove();
  }, bannerDuration);

  const cleanupElements: HTMLElement[] = [];
  const impactTargets = resolveImpactTargets(
    root,
    bfBounds,
    actor,
    events,
    preBoardRects,
  );

  // 2. Reduced-motion mode: static highlights on affected rows & targets only
  if (reduced) {
    for (const row of profile.ownerRows) {
      const lane = root.querySelector<HTMLElement>(
        `.lane[data-side="${actor}"][data-row="${row}"]`,
      );
      if (lane) {
        lane.classList.add('leader-lane-highlight');
        cleanupElements.push(lane);
      }
    }
    if (profile.weatherScope && profile.weatherScope !== 'all') {
      root
        .querySelectorAll<HTMLElement>(`.lane[data-row="${profile.weatherScope}"]`)
        .forEach((lane) => {
          lane.classList.add(
            profile.weatherMode === 'apply-frost'
              ? 'leader-lane-frost-highlight'
              : 'leader-lane-highlight',
          );
          cleanupElements.push(lane);
        });
    }
    for (const target of impactTargets) {
      if (target.element) {
        target.element.classList.add('leader-target-damage-highlight');
        cleanupElements.push(target.element);
      }
    }
    spawnBoostedUnitFlashes(
      doc,
      root,
      battlefield,
      bfBounds,
      actor,
      profile,
      events,
      cleanupElements,
      true,
    );
    if (profile.hasCardDrawFlash) {
      spawnCardDrawFlash(
        doc,
        root,
        battlefield,
        bfBounds,
        actor,
        profile.palette,
        events,
        cleanupElements,
        true,
      );
    }
    globalThis.setTimeout(() => {
      for (const el of cleanupElements) {
        el.classList.remove(...TEMP_HIGHLIGHT_CLASSES);
      }
    }, LEADER_REDUCED_DURATION_MS);
    return;
  }

  // 3. Full Choreography Overlay Layer (clipped to .battlefield, z-index 858)
  const layer = doc.createElement('div');
  layer.className = `leader-fx-layer kind-${profile.visualKind} palette-${profile.palette}`;
  layer.dataset.leaderId = profile.leaderId;
  layer.dataset.visualKind = profile.visualKind;
  layer.dataset.actor = actor;
  layer.setAttribute('aria-hidden', 'true');
  layer.style.left = `${bfBounds.left - rootBounds.left}px`;
  layer.style.top = `${bfBounds.top - rootBounds.top}px`;
  layer.style.width = `${bfBounds.width}px`;
  layer.style.height = `${bfBounds.height}px`;

  // Horn abilities (pl_l1, fr_l2, es_l1, os_l1)
  if (
    profile.visualKind === 'horn-hussar' ||
    profile.visualKind === 'horn-musketeers' ||
    profile.visualKind === 'horn-tercio' ||
    profile.visualKind === 'horn-bombards'
  ) {
    const targetRow = profile.ownerRows[0] ?? 'close';
    const lane = root.querySelector<HTMLElement>(
      `.lane[data-side="${actor}"][data-row="${targetRow}"]`,
    );
    if (lane) {
      lane.classList.add('leader-lane-highlight');
      cleanupElements.push(lane);
      spawnHornEffects(
        doc,
        layer,
        lane.getBoundingClientRect(),
        bfBounds,
        profile,
        actor,
      );
    }
  }

  // pl_l2: Stefan Czarniecki — 350ms golden weather-clear burst + close momentum wave
  if (profile.visualKind === 'weather-breach') {
    const clearBurst = doc.createElement('div');
    clearBurst.className = 'leader-weather-clear-all';
    layer.append(clearBurst);

    const closeLane = root.querySelector<HTMLElement>(
      `.lane[data-side="${actor}"][data-row="close"]`,
    );
    if (closeLane) {
      closeLane.classList.add('leader-lane-highlight');
      cleanupElements.push(closeLane);
      const wave = doc.createElement('div');
      wave.className = 'leader-lane-fx leader-breach-wave';
      wave.dataset.actor = actor;
      positionOverRect(wave, closeLane.getBoundingClientRect(), bfBounds);
      layer.append(wave);
    }
  }

  // fr_l1 & br_l4: Table intrigue / venom flash
  if (profile.visualKind === 'spy-slashes') {
    const tableFlash = doc.createElement('div');
    tableFlash.className = 'leader-table-flash flash-intrigue';
    layer.append(tableFlash);
  } else if (profile.visualKind === 'poison-daggers') {
    const tableFlash = doc.createElement('div');
    tableFlash.className = 'leader-table-flash flash-venom';
    layer.append(tableFlash);
  }

  // es_l2: Książę Alba — Ice-blue frost wave rolling across Close rows
  if (profile.visualKind === 'frost-volley') {
    root
      .querySelectorAll<HTMLElement>('.lane[data-row="close"]')
      .forEach((lane) => {
        lane.classList.add('leader-lane-frost-highlight');
        cleanupElements.push(lane);
        const frostWave = doc.createElement('div');
        frostWave.className = 'leader-lane-fx leader-frost-wave';
        positionOverRect(frostWave, lane.getBoundingClientRect(), bfBounds);
        layer.append(frostWave);
      });
  }

  // os_l2 & br_l3: Cloud-parting burst over Siege rows
  if (
    profile.visualKind === 'artillery-barrage' ||
    profile.visualKind === 'burning-battery'
  ) {
    root
      .querySelectorAll<HTMLElement>('.lane[data-row="siege"]')
      .forEach((lane) => {
        const clearSiege = doc.createElement('div');
        clearSiege.className = 'leader-lane-fx leader-siege-clear';
        positionOverRect(clearSiege, lane.getBoundingClientRect(), bfBounds);
        layer.append(clearSiege);
      });
  }

  // br_l1, br_l2, br_l3: Barbarian owner row waves (crimson raid / ranged ambush / burning battery)
  if (
    profile.visualKind === 'raid-cleave' ||
    profile.visualKind === 'ambush-arrow' ||
    profile.visualKind === 'burning-battery'
  ) {
    const targetRow = profile.ownerRows[0];
    if (targetRow) {
      const lane = root.querySelector<HTMLElement>(
        `.lane[data-side="${actor}"][data-row="${targetRow}"]`,
      );
      if (lane) {
        lane.classList.add('leader-lane-highlight');
        cleanupElements.push(lane);
        const wave = doc.createElement('div');
        wave.className =
          profile.visualKind === 'burning-battery'
            ? 'leader-lane-fx leader-fire-wave'
            : `leader-lane-fx leader-row-surge palette-${profile.palette}`;
        positionOverRect(wave, lane.getBoundingClientRect(), bfBounds);
        layer.append(wave);
      }
    }
  }

  // br_l5: Wilk z Karpat — Silvery fog plumes flowing onto Ranged
  if (profile.visualKind === 'carpathian-fog') {
    root
      .querySelectorAll<HTMLElement>('.lane[data-row="ranged"]')
      .forEach((lane) => {
        const fog = doc.createElement('div');
        fog.className = 'leader-lane-fx leader-fog-plumes';
        positionOverRect(fog, lane.getBoundingClientRect(), bfBounds);
        layer.append(fog);
      });
  }

  // Boosted unit flashes (pl_l2, br_l1, br_l2, br_l3, br_l5)
  spawnBoostedUnitFlashes(
    doc,
    root,
    layer,
    bfBounds,
    actor,
    profile,
    events,
    cleanupElements,
    false,
  );

  // Offensive strikes (slashes, musket streaks, heavy artillery impacts, ambush arrow)
  if (profile.attackStyle && impactTargets.length > 0) {
    if (
      profile.attackStyle === 'slash-intrigue' ||
      profile.attackStyle === 'slash-poison' ||
      profile.attackStyle === 'slash-cleave'
    ) {
      impactTargets.forEach((target, idx) => {
        spawnSlashEffect(doc, layer, target, profile.attackStyle as 'slash-intrigue' | 'slash-poison' | 'slash-cleave', idx);
      });
    } else {
      const launchRow: BattleRow =
        profile.attackStyle === 'artillery-heavy' ? 'siege' : 'ranged';
      const origin = resolveActorLaunchPoint(root, bfBounds, actor, launchRow);
      impactTargets.forEach((target, idx) => {
        spawnProjectileStrike(
          doc,
          layer,
          origin,
          target,
          profile.attackStyle as 'musket-volley' | 'artillery-heavy' | 'ambush-arrow',
          idx,
        );
      });
    }
  }

  // Card draw flash (fr_l1, br_l4)
  if (profile.hasCardDrawFlash) {
    spawnCardDrawFlash(
      doc,
      root,
      layer,
      bfBounds,
      actor,
      profile.palette,
      events,
      cleanupElements,
      false,
    );
  }

  root.append(layer);

  globalThis.setTimeout(() => {
    layer.remove();
    for (const el of cleanupElements) {
      el.classList.remove(...TEMP_HIGHLIGHT_CLASSES);
    }
  }, profile.sequenceDurationMs);
}
