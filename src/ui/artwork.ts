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
