import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('v35 immutable asset extraction', () => {
  it('provides a complete and reproducible asset manifest', () => {
    const manifestPath = join(process.cwd(), 'assets', 'manifest.v35.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

    expect(manifest.source).toBe('legacy/game-reference.html');
    expect(manifest.assets).toHaveLength(140);

    const ids = new Set<string>();
    const files = new Set<string>();
    for (const asset of manifest.assets) {
      expect(ids.has(asset.sourceId)).toBe(false);
      expect(files.has(asset.file)).toBe(false);
      ids.add(asset.sourceId);
      files.add(asset.file);

      const bytes = readFileSync(join(process.cwd(), asset.file));
      expect(bytes.length).toBe(asset.bytes);
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(asset.sha256);
    }

    expect(manifest.assets.filter((asset: { category: string }) => asset.category === 'graphics')).toHaveLength(118);
    expect(manifest.assets.filter((asset: { category: string }) => asset.category === 'audio')).toHaveLength(22);
  });

  it('does not modify the immutable legacy reference', () => {
    const legacy = join(process.cwd(), 'legacy', 'game-reference.html');
    expect(createHash('sha256').update(readFileSync(legacy)).digest('hex')).toBe(
      '6daee1c51272b886597d1c4879bcf8b71a4a9fcf1096853f29019387127bc8d1',
    );
    expect(statSync(legacy).size).toBe(25632978);
  });
});
