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

function startMusic(key: string, volume: number): Promise<void> {
  const musicUrl = musicByFaction.get(key);
  if (!musicUrl) throw new RangeError(`Unknown faction music: ${key}`);

  if (activeFaction !== key || !activeAudio) {
    activeAudio?.pause();
    activeAudio = new Audio(musicUrl);
    activeAudio.loop = true;
    activeFaction = key;
  }
  activeAudio.volume = volume;

  return musicEnabled ? playAudio(activeAudio) : Promise.resolve();
}

export function startFactionMusic(factionId: string): Promise<void> {
  return startMusic(factionId, MUSIC_VOLUME);
}

/**
 * Spokojne tło kampanii: dłuższy miks utworu nacji (wolniejszy, przygaszony,
 * z przenikaniem), grany ciszej niż muzyka bitewna.
 */
export function startCampaignMusic(factionId: string): Promise<void> {
  const key = `campaign-${factionId}`;
  return startMusic(musicByFaction.has(key) ? key : factionId, 0.26);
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
