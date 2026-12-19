import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isMusicEnabled,
  setMusicEnabled,
  startFactionMusic,
  stopFactionMusic,
} from '../../src/audio/music';

class FakeAudio {
  static instances: FakeAudio[] = [];

  readonly src: string;
  loop = false;
  volume = 1;
  paused = true;

  constructor(src: string) {
    this.src = src;
    FakeAudio.instances.push(this);
  }

  play(): Promise<void> {
    this.paused = false;
    return Promise.resolve();
  }

  pause(): void {
    this.paused = true;
  }
}

describe('faction music', () => {
  beforeEach(() => {
    FakeAudio.instances = [];
    vi.stubGlobal('Audio', FakeAudio);
  });

  afterEach(async () => {
    stopFactionMusic();
    await setMusicEnabled(true);
    vi.unstubAllGlobals();
  });

  it('loops the selected faction track and supports mute and resume', async () => {
    await startFactionMusic('france');

    const audio = FakeAudio.instances[0];
    expect(audio?.src).toMatch(/france\.m4a$/);
    expect(audio?.loop).toBe(true);
    expect(audio?.paused).toBe(false);

    await setMusicEnabled(false);
    expect(isMusicEnabled()).toBe(false);
    expect(audio?.paused).toBe(true);

    await setMusicEnabled(true);
    expect(audio?.paused).toBe(false);
    expect(FakeAudio.instances).toHaveLength(1);
  });

  it('rejects unknown faction tracks rather than silently selecting another', () => {
    expect(() => startFactionMusic('barbarian')).toThrow(
      'Unknown faction music: barbarian',
    );
  });
});
