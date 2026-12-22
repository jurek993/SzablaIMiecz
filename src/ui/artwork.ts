const graphics = import.meta.glob<string>(
  '../../assets/graphics/*.{webp,jpg,jpeg}',
  {
  eager: true,
  query: '?url',
  import: 'default',
  },
);

const graphicsById = new Map(
  Object.entries(graphics).map(([path, url]) => [
    path.split('/').at(-1)?.replace(/\.(?:webp|jpe?g)$/i, '') ?? '',
    url,
  ]),
);

export function getGraphicUrl(id: string): string {
  const url = graphicsById.get(id);
  if (!url) throw new RangeError(`Unknown graphic: ${id}`);
  return url;
}

export function getOptionalGraphicUrl(id: string): string | undefined {
  try {
    return getGraphicUrl(id);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return undefined;
  }
}

export function preloadBattleArtwork(
  graphicIds: readonly string[],
  onProgress?: (loaded: number, total: number) => void,
  timeoutMs = 3000,
): Promise<void> {
  const urls = Array.from(
    new Set(
      graphicIds
        .map((id) => getOptionalGraphicUrl(id))
        .filter((url): url is string => Boolean(url)),
    ),
  );
  const total = urls.length;
  if (total === 0 || typeof Image === 'undefined') {
    onProgress?.(total, total);
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    let loaded = 0;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    const step = () => {
      loaded += 1;
      onProgress?.(loaded, total);
      if (loaded >= total) finish();
    };

    onProgress?.(0, total);
    for (const url of urls) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = step;
      img.onerror = step;
      img.src = url;
      if (img.complete) {
        img.onload = null;
        img.onerror = null;
        step();
      }
    }
  });
}
