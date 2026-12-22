import type { PlayerId } from '../game/battle';

export interface QueuedBannerItem {
  kind: 'toast' | 'order' | 'round';
  side?: PlayerId | 'round';
  icon?: string;
  title: string;
  subtitle?: string;
  tone?: 'order' | 'bluff' | 'recon' | 'round';
  durationMs: number;
}

const queuesByRoot = new WeakMap<HTMLElement, BattleBannerQueue>();

function isReducedMotion(): boolean {
  if (typeof globalThis.matchMedia !== 'function') return false;
  return globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export class BattleBannerQueue {
  private readonly items: QueuedBannerItem[] = [];
  private activeNode: HTMLElement | null = null;
  private activeTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  private destroyed = false;

  constructor(private readonly root: HTMLElement) {}

  enqueue(item: QueuedBannerItem): void {
    if (this.destroyed) return;
    // Cap queue length so rapid clicks never build an unbounded backlog
    if (this.items.length >= 4) {
      this.items.shift();
    }
    this.items.push(item);
    if (!this.activeNode && this.activeTimer === null) {
      this.pump();
    }
  }

  clear(): void {
    this.items.length = 0;
    if (this.activeTimer !== null) {
      globalThis.clearTimeout(this.activeTimer);
      this.activeTimer = null;
    }
    if (this.activeNode) {
      this.activeNode.remove();
      this.activeNode = null;
    }
    this.root
      .querySelectorAll('.battle-action-toast, .order-activation-banner, .round-result-banner')
      .forEach((node) => node.remove());
  }

  destroy(): void {
    this.destroyed = true;
    this.clear();
  }

  private pump(): void {
    if (this.destroyed) return;
    const next = this.items.shift();
    if (!next) return;
    const battlefield = this.root.querySelector<HTMLElement>('.battlefield');
    if (!battlefield) {
      this.items.length = 0;
      return;
    }

    // Never allow more than one toast/banner at a time
    battlefield
      .querySelectorAll('.battle-action-toast, .order-activation-banner, .round-result-banner')
      .forEach((node) => node.remove());

    const el = document.createElement('div');
    el.setAttribute('aria-hidden', 'true');
    el.dataset.bannerKind = next.kind;

    if (next.kind === 'toast') {
      const side = next.side ?? 'round';
      el.className = `battle-action-toast toast-${side}`;
      const prefix = side === 'ai' ? 'Wróg' : side === 'player' ? 'Ty' : 'Bitwa';
      const sideSpan = document.createElement('span');
      sideSpan.className = 'toast-side';
      sideSpan.textContent = prefix;
      const iconSpan = document.createElement('span');
      iconSpan.className = 'toast-icon';
      iconSpan.textContent = next.icon ?? '';
      const msgSpan = document.createElement('span');
      msgSpan.className = 'toast-msg';
      msgSpan.textContent = next.title;
      el.append(sideSpan, iconSpan, msgSpan);
    } else if (next.kind === 'round') {
      el.className = 'round-result-banner';
      const strong = document.createElement('strong');
      strong.textContent = next.title;
      el.append(strong);
      if (next.subtitle) {
        const sub = document.createElement('span');
        sub.textContent = next.subtitle;
        el.append(sub);
      }
    } else {
      el.className = `order-activation-banner banner-tone-${next.tone ?? 'order'}`;
      const strong = document.createElement('strong');
      strong.textContent = next.title;
      el.append(strong);
      if (next.subtitle) {
        const sub = document.createElement('span');
        sub.textContent = next.subtitle;
        el.append(sub);
      }
    }

    battlefield.append(el);
    this.activeNode = el;
    const duration = isReducedMotion()
      ? Math.min(480, next.durationMs)
      : next.durationMs;
    this.activeTimer = globalThis.setTimeout(() => {
      el.remove();
      if (this.activeNode === el) this.activeNode = null;
      this.activeTimer = null;
      this.pump();
    }, duration);
  }
}

export function getBattleBannerQueue(root: HTMLElement): BattleBannerQueue {
  let queue = queuesByRoot.get(root);
  if (!queue) {
    queue = new BattleBannerQueue(root);
    queuesByRoot.set(root, queue);
  }
  return queue;
}

export function destroyBattleBannerQueue(root: HTMLElement): void {
  const queue = queuesByRoot.get(root);
  if (queue) {
    queue.destroy();
    queuesByRoot.delete(root);
  }
}
