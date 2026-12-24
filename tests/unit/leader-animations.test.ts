import { afterEach, describe, expect, it, vi } from 'vitest';
import { COMMANDER_DEFINITIONS, FACTION_DEFINITIONS } from '../../src/content/factions';
import type { BattleEvent, BattleRow, PlayerId } from '../../src/game/battle';
import {
  animateLeaderEvents,
  getLeaderAnimationProfile,
  LEADER_ANIMATION_PROFILES,
  LEADER_BANNER_DURATION_MS,
  LEADER_SEQUENCE_DURATION_MS,
} from '../../src/ui/leader-animations';

interface BoxRect {
  left: number;
  top: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
  x: number;
  y: number;
  toJSON(): unknown;
}

function makeRect(left: number, top: number, width: number, height: number): BoxRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({ left, top, width, height }),
  };
}

function camelToKebab(key: string): string {
  return key.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`);
}

function kebabToCamel(key: string): string {
  return key.replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

class FakeClassList {
  private readonly set = new Set<string>();
  constructor(private readonly owner: FakeElement) {}
  syncFromAttr(raw: string): void {
    this.set.clear();
    for (const token of raw.split(/\s+/).filter(Boolean)) {
      this.set.add(token);
    }
  }
  toString(): string {
    return [...this.set].join(' ');
  }
  add(...tokens: string[]): void {
    for (const token of tokens) {
      if (token) this.set.add(token);
    }
    this.owner.syncClassAttr();
  }
  remove(...tokens: string[]): void {
    for (const token of tokens) {
      this.set.delete(token);
    }
    this.owner.syncClassAttr();
  }
  contains(token: string): boolean {
    return this.set.has(token);
  }
}

class FakeStyle {
  private readonly props = new Map<string, string>();
  left = '';
  top = '';
  width = '';
  height = '';
  maxWidth = '';
  setProperty(name: string, value: string): void {
    this.props.set(name, value);
  }
  getPropertyValue(name: string): string {
    return this.props.get(name) ?? '';
  }
}

class FakeElement {
  readonly tagName: string;
  readonly ownerDocument: FakeDocument;
  parentElement: FakeElement | null = null;
  readonly children: FakeElement[] = [];
  readonly classList: FakeClassList;
  readonly style = new FakeStyle();
  readonly dataset: Record<string, string>;
  private readonly attrs = new Map<string, string>();
  private rawHtml = '';
  private rect: BoxRect = makeRect(0, 0, 390, 60);

  constructor(tagName: string, ownerDocument: FakeDocument, rect?: BoxRect) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = ownerDocument;
    this.classList = new FakeClassList(this);
    if (rect) this.rect = rect;
    const attrs = this.attrs;
    this.dataset = new Proxy<Record<string, string>>(
      {},
      {
        get(_, prop: string) {
          return attrs.get(`data-${camelToKebab(prop)}`) ?? '';
        },
        set(_, prop: string, value: string) {
          attrs.set(`data-${camelToKebab(prop)}`, String(value));
          return true;
        },
      },
    );
  }

  setRect(rect: BoxRect): this {
    this.rect = rect;
    return this;
  }

  get id(): string {
    return this.attrs.get('id') ?? '';
  }

  set id(value: string) {
    this.attrs.set('id', value);
  }

  get className(): string {
    return this.classList.toString();
  }

  set className(value: string) {
    this.attrs.set('class', value);
    this.classList.syncFromAttr(value);
  }

  syncClassAttr(): void {
    this.attrs.set('class', this.classList.toString());
  }

  get innerHTML(): string {
    return this.rawHtml;
  }

  set innerHTML(value: string) {
    this.rawHtml = value;
    this.children.length = 0;
  }

  get textContent(): string {
    if (this.children.length > 0) {
      return this.children.map((child) => child.textContent).join('');
    }
    return this.rawHtml
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
  }

  set textContent(value: string) {
    this.rawHtml = value;
    this.children.length = 0;
  }

  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
    if (name === 'class') this.classList.syncFromAttr(value);
    if (name.startsWith('data-')) {
      const camel = kebabToCamel(name.slice(5));
      void camel;
    }
  }

  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }

  append(...nodes: FakeElement[]): void {
    for (const node of nodes) {
      node.remove();
      node.parentElement = this;
      this.children.push(node);
    }
  }

  remove(): void {
    if (!this.parentElement) return;
    const idx = this.parentElement.children.indexOf(this);
    if (idx >= 0) this.parentElement.children.splice(idx, 1);
    this.parentElement = null;
  }

  getBoundingClientRect(): DOMRect {
    return this.rect as unknown as DOMRect;
  }

  private matchesSimpleSelector(simple: string): boolean {
    let remaining = simple.trim();
    if (!remaining) return false;

    const attrPattern = /\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]/g;
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = attrPattern.exec(simple)) !== null) {
      const [, attrName, attrVal] = attrMatch;
      const actual = this.getAttribute(attrName!);
      if (actual === null) return false;
      if (attrVal !== undefined && actual !== attrVal) return false;
    }
    remaining = remaining.replace(attrPattern, '');

    const idMatch = remaining.match(/#([a-zA-Z0-9_-]+)/);
    if (idMatch && this.id !== idMatch[1]) return false;
    remaining = remaining.replace(/#[a-zA-Z0-9_-]+/g, '');

    const classMatches = [...remaining.matchAll(/\.([a-zA-Z0-9_-]+)/g)];
    for (const match of classMatches) {
      if (!this.classList.contains(match[1]!)) return false;
    }
    remaining = remaining.replace(/\.[a-zA-Z0-9_-]+/g, '').trim();

    if (remaining && remaining !== '*' && this.tagName !== remaining.toUpperCase()) {
      return false;
    }
    return true;
  }

  private matchesChain(parts: readonly string[]): boolean {
    const last = parts[parts.length - 1];
    if (!last || !this.matchesSimpleSelector(last)) return false;
    if (parts.length === 1) return true;

    let ancestor = this.parentElement;
    let idx = parts.length - 2;
    while (ancestor && idx >= 0) {
      if (ancestor.matchesSimpleSelector(parts[idx]!)) {
        idx -= 1;
      }
      ancestor = ancestor.parentElement;
    }
    return idx < 0;
  }

  matchesSelectorGroup(selector: string): boolean {
    return selector
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .some((group) => this.matchesChain(group.split(/\s+/)));
  }

  querySelectorAll<T = FakeElement>(selector: string): T[] {
    const results: FakeElement[] = [];
    const visit = (node: FakeElement): void => {
      for (const child of node.children) {
        if (child.matchesSelectorGroup(selector)) {
          results.push(child);
        }
        visit(child);
      }
    };
    visit(this);
    return results as unknown as T[];
  }

  querySelector<T = FakeElement>(selector: string): T | null {
    return this.querySelectorAll<T>(selector)[0] ?? null;
  }
}

class FakeDocument {
  createElement(tag: string): FakeElement {
    return new FakeElement(tag, this);
  }
}

function createMockBattleDom() {
  const doc = new FakeDocument();
  const root = doc.createElement('div').setRect(makeRect(0, 0, 390, 844));
  root.id = 'app';

  const battlefield = doc.createElement('main').setRect(makeRect(0, 48, 390, 560));
  battlefield.className = 'battlefield';
  root.append(battlefield);

  const createHalf = (side: PlayerId, topOffset: number) => {
    const half = doc.createElement('div').setRect(makeRect(0, topOffset, 390, 260));
    half.id = side === 'ai' ? 'enemyHalf' : 'playerHalf';
    half.className = 'board-half';

    const fortSlot = doc
      .createElement('div')
      .setRect(makeRect(8, topOffset + 4, 150, 38));
    fortSlot.className = 'fortification-slot fort-active';
    fortSlot.dataset.side = side;
    half.append(fortSlot);

    const fortDome = doc
      .createElement('svg')
      .setRect(makeRect(0, topOffset, 390, 260));
    fortDome.className = 'fortification-dome';
    fortDome.dataset.side = side;
    half.append(fortDome);

    const rowOrder: BattleRow[] =
      side === 'ai' ? ['siege', 'ranged', 'close'] : ['close', 'ranged', 'siege'];
    rowOrder.forEach((row, idx) => {
      const laneTop = topOffset + 46 + idx * 70;
      const lane = doc
        .createElement('div')
        .setRect(makeRect(6, laneTop, 378, 64));
      lane.className = side === 'ai' ? 'lane enemy-lane' : 'lane player-lane';
      lane.dataset.side = side;
      lane.dataset.row = row;

      for (let c = 1; c <= 2; c += 1) {
        const card = doc
          .createElement('div')
          .setRect(makeRect(52 + (c - 1) * 76, laneTop + 4, 68, 56));
        card.className = 'card board-card';
        card.dataset.side = side;
        card.dataset.row = row;
        card.dataset.cardUid = `${side}-${row}-${c}`;
        lane.append(card);
      }
      half.append(lane);
    });

    battlefield.append(half);
  };

  createHalf('ai', 52);
  createHalf('player', 340);

  const playerHand = doc.createElement('div').setRect(makeRect(0, 720, 390, 100));
  playerHand.id = 'playerHand';
  const drawnCard = doc.createElement('button').setRect(makeRect(20, 726, 66, 88));
  drawnCard.className = 'card hand-card';
  drawnCard.dataset.cardUid = 'drawn-card-1';
  playerHand.append(drawnCard);
  root.append(playerHand);

  return { doc, root, rootAsHtml: root as unknown as HTMLElement };
}

describe('commander ability animation profiles', () => {
  it('defines a distinct, non-fallback profile for all 17 commander IDs in FACTION_DEFINITIONS', () => {
    const allLeaders = FACTION_DEFINITIONS.flatMap((faction) =>
      faction.leaders.map((leader) => ({ faction, leader })),
    );
    expect(allLeaders).toHaveLength(17);
    expect(COMMANDER_DEFINITIONS).toHaveLength(17);
    expect(Object.keys(LEADER_ANIMATION_PROFILES)).toHaveLength(17);

    const seenVisualKinds = new Set<string>();
    for (const { faction, leader } of allLeaders) {
      const profile = getLeaderAnimationProfile(leader.id);
      expect(profile, `Missing animation profile for ${leader.id}`).toBeDefined();
      expect(profile!.leaderId).toBe(leader.id);
      expect(profile!.factionId).toBe(faction.id);
      expect(profile!.emblem).toBe(faction.emblem);
      expect(profile!.fullTitle).toBe(leader.name);
      expect(profile!.commanderName.length).toBeGreaterThan(0);
      expect(profile!.abilityName.length).toBeGreaterThan(0);
      expect(`${profile!.commanderName} — ${profile!.abilityName}`).toBe(leader.name);
      expect(profile!.bannerDurationMs).toBeLessThanOrEqual(850);
      expect(profile!.sequenceDurationMs).toBeLessThanOrEqual(900);
      seenVisualKinds.add(profile!.visualKind);
    }

    // Every single one of the 17 commanders has its own unique visualKind
    expect(seenVisualKinds.size).toBe(17);
    expect(getLeaderAnimationProfile('unknown_leader_id')).toBeUndefined();
  });
});

describe('commander ability DOM choreography, fortification interception & reduced motion', () => {
  const originalMatchMedia = globalThis.matchMedia;

  afterEach(() => {
    vi.useRealTimers();
    if (originalMatchMedia) {
      globalThis.matchMedia = originalMatchMedia;
    } else {
      Reflect.deleteProperty(globalThis, 'matchMedia');
    }
  });

  it('spawns the heraldic banner and unique FX for all 17 commanders and cleans up all temporary DOM <= 900 ms', () => {
    vi.useFakeTimers();
    globalThis.matchMedia = vi.fn().mockReturnValue({ matches: false });

    for (const leader of COMMANDER_DEFINITIONS) {
      const { root, rootAsHtml } = createMockBattleDom();
      const actor: PlayerId = leader.id.startsWith('br_') ? 'ai' : 'player';
      const opponent: PlayerId = actor === 'player' ? 'ai' : 'player';
      const events: BattleEvent[] = [
        { type: 'leader-used', actor, leaderId: leader.id },
        { type: 'horn-activated', actor, row: 'close' },
        { type: 'card-boosted', actor, row: 'close', cardUid: `${actor}-close-1`, delta: 2 },
        { type: 'cards-drawn', actor, count: 1, cardUids: ['drawn-card-1'] },
        {
          type: 'damage-applied',
          actor,
          target: opponent,
          row: 'close',
          cardUid: `${opponent}-close-1`,
          amount: 2,
        },
        {
          type: 'damage-applied',
          actor,
          target: opponent,
          row: 'ranged',
          cardUid: `${opponent}-ranged-1`,
          amount: 2,
        },
      ];

      animateLeaderEvents(rootAsHtml, events);

      const banners = root.querySelectorAll('.leader-banner');
      expect(banners).toHaveLength(1);
      expect(banners[0]!.dataset.leaderId).toBe(leader.id);
      expect(banners[0]!.dataset.actor).toBe(actor);
      expect(banners[0]!.textContent).toContain(leader.name);

      const layers = root.querySelectorAll('.leader-fx-layer');
      expect(layers).toHaveLength(1);
      expect(layers[0]!.children.length).toBeGreaterThan(0);

      // Banner is removed at <= 850 ms
      vi.advanceTimersByTime(LEADER_BANNER_DURATION_MS);
      expect(root.querySelectorAll('.leader-banner')).toHaveLength(0);

      // Entire FX sequence & all temporary classes are removed at <= 900 ms
      vi.advanceTimersByTime(LEADER_SEQUENCE_DURATION_MS - LEADER_BANNER_DURATION_MS);
      expect(root.querySelectorAll('.leader-fx-layer')).toHaveLength(0);
      expect(
        root.querySelectorAll(
          '.leader-lane-highlight, .leader-lane-frost-highlight, .leader-target-highlight, .leader-target-damage-highlight, .leader-unit-breach-flash, .leader-drawn-card-flash',
        ),
      ).toHaveLength(0);
    }
  });

  it('replaces any existing action toast or previous commander banner so banners never stack', () => {
    vi.useFakeTimers();
    globalThis.matchMedia = vi.fn().mockReturnValue({ matches: false });
    const { doc, root, rootAsHtml } = createMockBattleDom();

    const oldToast = doc.createElement('div');
    oldToast.className = 'battle-action-toast';
    root.querySelector('.battlefield')!.append(oldToast);

    animateLeaderEvents(rootAsHtml, [
      { type: 'leader-used', actor: 'player', leaderId: 'pl_l1' },
    ]);
    expect(root.querySelectorAll('.battle-action-toast')).toHaveLength(0);
    expect(root.querySelectorAll('.leader-banner')).toHaveLength(1);
    expect(root.querySelector('.leader-banner')!.dataset.leaderId).toBe('pl_l1');

    animateLeaderEvents(rootAsHtml, [
      { type: 'leader-used', actor: 'ai', leaderId: 'os_l2' },
    ]);
    expect(root.querySelectorAll('.leader-banner')).toHaveLength(1);
    expect(root.querySelector('.leader-banner')!.dataset.leaderId).toBe('os_l2');
    expect(root.querySelectorAll('.leader-fx-layer')).toHaveLength(1);
  });

  it('targets the enemy Fortification slot/dome when commander damage is intercepted (fortification-damaged)', () => {
    vi.useFakeTimers();
    globalThis.matchMedia = vi.fn().mockReturnValue({ matches: false });
    const { root, rootAsHtml } = createMockBattleDom();

    animateLeaderEvents(rootAsHtml, [
      { type: 'leader-used', actor: 'player', leaderId: 'os_l2' },
      {
        type: 'fortification-damaged',
        actor: 'player',
        target: 'ai',
        cardUid: 'fort-ai',
        definitionId: 'hist_fr_linie_vaubana',
        amount: 3,
        defenseBefore: 4,
        defenseAfter: 1,
        maxDefense: 4,
        intercepted: true,
        targetCardUid: 'ai-close-1',
        targetRow: 'close',
      },
    ]);

    const puffs = root.querySelectorAll('.leader-artillery-puff');
    expect(puffs).toHaveLength(1);
    expect(puffs[0]!.dataset.hitTarget).toBe('fortification');
    expect(puffs[0]!.classList.contains('fort-dome-deflect')).toBe(true);

    const protectedUnit = root.querySelector('.board-card[data-card-uid="ai-close-1"]')!;
    expect(protectedUnit.classList.contains('unit-damaged-hit')).toBe(false);
    expect(protectedUnit.classList.contains('leader-target-damage-highlight')).toBe(false);
  });

  it('respects prefers-reduced-motion: reduce by omitting motion FX and showing only banner + static highlights', () => {
    vi.useFakeTimers();
    globalThis.matchMedia = vi.fn().mockReturnValue({ matches: true });
    const { root, rootAsHtml } = createMockBattleDom();

    animateLeaderEvents(rootAsHtml, [
      { type: 'leader-used', actor: 'player', leaderId: 'es_l2' },
      {
        type: 'weather-changed',
        actor: 'player',
        weather: { frost: true, fog: false, rain: false },
      },
      {
        type: 'damage-applied',
        actor: 'player',
        target: 'ai',
        row: 'ranged',
        cardUid: 'ai-ranged-1',
        amount: 2,
      },
    ]);

    // Banner is shown in reduced-motion static mode
    const banner = root.querySelector('.leader-banner');
    expect(banner).not.toBeNull();
    expect(banner!.classList.contains('is-reduced-motion')).toBe(true);

    // No animated particle/projectile/wave overlay is created
    expect(root.querySelectorAll('.leader-fx-layer')).toHaveLength(0);
    expect(root.querySelectorAll('.leader-musket-streak, .leader-frost-wave')).toHaveLength(0);

    // Affected close lanes & hit target receive static highlight classes
    expect(root.querySelectorAll('.leader-lane-frost-highlight')).toHaveLength(2);
    const hitCard = root.querySelector('.board-card[data-card-uid="ai-ranged-1"]')!;
    expect(hitCard.classList.contains('leader-target-damage-highlight')).toBe(true);

    // Everything cleans up within <= 850 ms
    vi.advanceTimersByTime(850);
    expect(root.querySelectorAll('.leader-banner')).toHaveLength(0);
    expect(root.querySelectorAll('.leader-lane-frost-highlight')).toHaveLength(0);
    expect(hitCard.classList.contains('leader-target-damage-highlight')).toBe(false);
  });
});
