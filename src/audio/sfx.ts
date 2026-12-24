import { isMusicEnabled } from './music';

export type BattleSfxKind = 'card' | 'hit' | 'flee' | 'bribe';

let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!audioContext) {
    try {
      audioContext = new Ctor();
    } catch {
      return null;
    }
  }
  return audioContext;
}

export function playBattleSfx(kind: BattleSfxKind): void {
  if (!isMusicEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx || ctx.state === 'suspended') return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === 'card') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.09);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.start(now);
      osc.stop(now + 0.11);
    } else if (kind === 'hit') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.14);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.start(now);
      osc.stop(now + 0.16);
    } else if (kind === 'flee') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.22);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now);
      osc.stop(now + 0.25);
    } else if (kind === 'bribe') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.setValueAtTime(880, now + 0.08);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.23);
    }
  } catch {
    // Ignore audio synthesis errors in restricted contexts
  }
}

export type CampaignSfxKind =
  | 'select'
  | 'march'
  | 'battle'
  | 'siege'
  | 'victory'
  | 'defeat'
  | 'truce'
  | 'endYear'
  | 'reward';

/** Efekty dźwiękowe kampanii syntezowane w WebAudio (bez plików). */
export function playCampaignSfx(kind: CampaignSfxKind): void {
  if (!isMusicEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => undefined);
  }
  try {
    const now = ctx.currentTime;
    const tone = (
      type: OscillatorType,
      from: number,
      to: number,
      start: number,
      duration: number,
      volume: number,
    ): void => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(from, now + start);
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(to, 1),
        now + start + duration,
      );
      gain.gain.setValueAtTime(volume, now + start);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + duration + 0.02);
    };
    const noise = (start: number, duration: number, volume: number, freq: number): void => {
      const buffer = ctx.createBuffer(1, ctx.sampleRate * duration, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = freq;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(volume, now + start);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + duration);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start(now + start);
    };

    switch (kind) {
      case 'select':
        tone('triangle', 520, 760, 0, 0.09, 0.05);
        break;
      case 'march':
        // Tętent kopyt: cztery krótkie uderzenia.
        for (let i = 0; i < 4; i += 1) {
          noise(i * 0.16, 0.07, 0.12, 500);
          tone('sine', 110, 60, i * 0.16, 0.08, 0.1);
        }
        break;
      case 'battle':
        noise(0, 0.35, 0.22, 900);
        tone('sawtooth', 180, 55, 0, 0.4, 0.12);
        tone('square', 392, 392, 0.05, 0.16, 0.06);
        tone('square', 523, 523, 0.22, 0.2, 0.06);
        break;
      case 'siege':
        noise(0, 0.6, 0.3, 300);
        tone('sine', 70, 34, 0, 0.65, 0.22);
        noise(0.45, 0.4, 0.16, 240);
        break;
      case 'victory':
        [523, 659, 784, 1047].forEach((freq, i) =>
          tone('triangle', freq, freq, i * 0.14, 0.24, 0.09),
        );
        break;
      case 'defeat':
        [392, 330, 262, 196].forEach((freq, i) =>
          tone('triangle', freq, freq * 0.94, i * 0.18, 0.3, 0.08),
        );
        break;
      case 'truce':
        tone('sine', 784, 784, 0, 0.18, 0.06);
        tone('sine', 988, 988, 0.14, 0.26, 0.06);
        break;
      case 'endYear':
        tone('sine', 440, 438, 0, 0.5, 0.07);
        tone('sine', 660, 658, 0.02, 0.35, 0.03);
        break;
      case 'reward':
        [659, 784, 988].forEach((freq, i) =>
          tone('sine', freq, freq, i * 0.1, 0.2, 0.07),
        );
        break;
    }
  } catch {
    // Ignore audio synthesis errors in restricted contexts
  }
}
