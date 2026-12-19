const musicFiles = import.meta.glob<string>(
  '../../assets/audio/music/*.{mp3,m4a}',
  {
    eager: true,
    query: '?url',
    import: 'default',
  },
);

const musicByFaction = new Map(
  Object.entries(musicFiles).map(([path, url]) => [
    path.split('/').at(-1)?.replace(/\.(mp3|m4a)$/, '') ?? '',
    url,
  ]),
);

const MUSIC_VOLUME = 0.42;
let activeAudio: HTMLAudioElement | null = null;
let activeFaction: string | null = null;
let musicEnabled = true;

async function playAudio(audio: HTMLAudioElement): Promise<void> {
  try {
    await audio.play();
  } catch (error) {
    audio.pause();
    throw error;
  }
}

export function startFactionMusic(factionId: string): Promise<void> {
  const musicUrl = musicByFaction.get(factionId);
  if (!musicUrl) throw new RangeError(`Unknown faction music: ${factionId}`);

  if (activeFaction !== factionId || !activeAudio) {
    activeAudio?.pause();
    activeAudio = new Audio(musicUrl);
    activeAudio.loop = true;
    activeAudio.volume = MUSIC_VOLUME;
    activeFaction = factionId;
  }

  return musicEnabled ? playAudio(activeAudio) : Promise.resolve();
}

export function setMusicEnabled(enabled: boolean): Promise<void> {
  musicEnabled = enabled;
  if (!activeAudio) return Promise.resolve();
  if (!enabled) {
    activeAudio.pause();
    return Promise.resolve();
  }
  return playAudio(activeAudio);
}

export function isMusicEnabled(): boolean {
  return musicEnabled;
}

export function stopFactionMusic(): void {
  activeAudio?.pause();
  activeAudio = null;
  activeFaction = null;
}
