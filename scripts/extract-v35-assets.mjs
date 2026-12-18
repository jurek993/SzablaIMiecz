/* global Buffer, console */

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = join(repoRoot, 'legacy', 'game-reference.html');
const manifestPath = join(repoRoot, 'assets', 'manifest.v35.json');

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function parseObjectEntries(source, objectName) {
  const declaration = new RegExp(`const\\s+${objectName}\\s*=\\s*(\\{[^]*?\\})\\s*;`);
  const match = declaration.exec(source);
  if (!match) throw new Error(`Missing ${objectName} in legacy source`);

  const entries = [];
  const entryPattern = /["']([^"']+)["']\s*:\s*["'](data:[^"']+)["']/g;
  let entry;
  while ((entry = entryPattern.exec(match[1])) !== null) {
    entries.push({ sourceId: entry[1], dataUri: entry[2] });
  }
  if (entries.length === 0) throw new Error(`No entries parsed from ${objectName}`);
  return entries;
}

function decodeDataUri(asset, sourceObject) {
  const comma = asset.dataUri.indexOf(',');
  if (comma < 0) throw new Error(`Invalid data URI for ${sourceObject}.${asset.sourceId}`);

  const header = asset.dataUri.slice(0, comma);
  const payload = asset.dataUri.slice(comma + 1);
  const mimeMatch = /^data:([^;,]+)/.exec(header);
  if (!mimeMatch) throw new Error(`Invalid MIME type for ${sourceObject}.${asset.sourceId}`);

  const mime = mimeMatch[1];
  const isBase64 = /;base64(?:;|$)/i.test(header);
  let bytes;
  if (isBase64) {
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(payload) || payload.length % 4 !== 0) {
      throw new Error(`Invalid base64 for ${sourceObject}.${asset.sourceId}`);
    }
    bytes = Buffer.from(payload, 'base64');
  } else {
    bytes = Buffer.from(decodeURIComponent(payload), 'utf8');
  }
  return { mime, bytes };
}

function validateSignature(asset) {
  const { mime, bytes } = asset;
  if (mime === 'image/webp' &&
      !(bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
        bytes.subarray(8, 12).toString('ascii') === 'WEBP')) {
    throw new Error(`Invalid WebP signature for ${asset.sourceId}`);
  }
  if (mime === 'audio/wav' &&
      !(bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
        bytes.subarray(8, 12).toString('ascii') === 'WAVE')) {
    throw new Error(`Invalid WAV signature for ${asset.sourceId}`);
  }
  if (mime === 'audio/mpeg' &&
      !(bytes.subarray(0, 3).toString('ascii') === 'ID3' ||
        (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0))) {
    throw new Error(`Invalid MPEG signature for ${asset.sourceId}`);
  }
  if (mime === 'audio/mp4' &&
      !(bytes.subarray(4, 8).toString('ascii') === 'ftyp')) {
    throw new Error(`Invalid MP4 signature for ${asset.sourceId}`);
  }
  if (mime === 'image/svg+xml' &&
      !bytes.subarray(0, 500).toString('utf8').includes('<svg')) {
    throw new Error(`Invalid SVG payload for ${asset.sourceId}`);
  }
}

function parseCampaignMotifs(source) {
  const names = {
    poland: 'ASSET_MOTIF_POLAND',
    france: 'ASSET_MOTIF_FRANCE',
    spain: 'ASSET_MOTIF_SPAIN',
    ottoman: 'ASSET_MOTIF_OTTOMAN',
  };
  const assets = [];
  for (const [theme, sourceId] of Object.entries(names)) {
    const pattern = new RegExp(`#campaignScreen\\.camp-theme-${theme}\\{[^]*?--cb-motif:\\s*url\\(["](data:image/svg\\+xml,[^"]+)["]\\)`);
    const match = pattern.exec(source);
    if (!match) throw new Error(`Missing campaign motif ${theme}`);
    const decoded = decodeDataUri({ sourceId, dataUri: match[1] }, 'CSS');
    assets.push({
      sourceId,
      sourceObject: 'CSS campaign motif',
      category: 'graphics',
      mime: decoded.mime,
      bytes: decoded.bytes,
      file: `assets/graphics/campaign_motif_${theme}.svg`,
    });
  }
  return assets;
}

export function extractV35Assets({ write = true } = {}) {
  const sourceBytes = readFileSync(sourcePath);
  const source = sourceBytes.toString('utf8');
  const assets = [];
  const seenIds = new Set();
  const seenFiles = new Set();

  for (const entry of parseObjectEntries(source, 'ASSETS')) {
    const decoded = decodeDataUri(entry, 'ASSETS');
    assets.push({
      sourceId: entry.sourceId,
      sourceObject: 'ASSETS',
      category: 'graphics',
      mime: decoded.mime,
      bytes: decoded.bytes,
      file: `assets/graphics/${entry.sourceId}.webp`,
    });
  }

  for (const entry of parseObjectEntries(source, 'AUDIO_ASSETS')) {
    const decoded = decodeDataUri(entry, 'AUDIO_ASSETS');
    const extension = decoded.mime === 'audio/mp4' ? 'm4a' : 'mp3';
    assets.push({
      sourceId: entry.sourceId,
      sourceObject: 'AUDIO_ASSETS',
      category: 'audio',
      mime: decoded.mime,
      bytes: decoded.bytes,
      file: `assets/audio/music/${entry.sourceId}.${extension}`,
    });
  }

  for (const entry of parseObjectEntries(source, 'SFX_ASSETS')) {
    const decoded = decodeDataUri(entry, 'SFX_ASSETS');
    assets.push({
      sourceId: entry.sourceId,
      sourceObject: 'SFX_ASSETS',
      category: 'audio',
      mime: decoded.mime,
      bytes: decoded.bytes,
      file: `assets/audio/sfx/${entry.sourceId}.wav`,
    });
  }

  assets.push(...parseCampaignMotifs(source));

  const manifestAssets = assets.map((asset) => {
    if (seenIds.has(asset.sourceId)) throw new Error(`Duplicate sourceId: ${asset.sourceId}`);
    if (seenFiles.has(asset.file)) throw new Error(`Duplicate file: ${asset.file}`);
    seenIds.add(asset.sourceId);
    seenFiles.add(asset.file);
    validateSignature(asset);
    return {
      sourceId: asset.sourceId,
      sourceObject: asset.sourceObject,
      category: asset.category,
      mime: asset.mime,
      file: asset.file,
      bytes: asset.bytes.length,
      sha256: sha256(asset.bytes),
    };
  });

  if (manifestAssets.length !== 140) {
    throw new Error(`Extraction completeness check failed: expected 140 assets, found ${manifestAssets.length}`);
  }
  const graphics = manifestAssets.filter((asset) => asset.category === 'graphics').length;
  const audio = manifestAssets.filter((asset) => asset.category === 'audio').length;
  if (graphics !== 118 || audio !== 22) {
    throw new Error(`Extraction category check failed: ${graphics} graphics, ${audio} audio`);
  }

  const extractedBytes = manifestAssets.reduce((sum, asset) => sum + asset.bytes, 0);
  const manifest = {
    source: 'legacy/game-reference.html',
    sourceSha256: sha256(sourceBytes),
    sourceBytes: sourceBytes.length,
    extractedAssetBytes: extractedBytes,
    extractedAssetCount: manifestAssets.length,
    assets: manifestAssets,
  };

  if (write) {
    for (const asset of assets) {
      const absolute = join(repoRoot, asset.file);
      mkdirSync(dirname(absolute), { recursive: true });
      writeFileSync(absolute, asset.bytes);
    }
    mkdirSync(dirname(manifestPath), { recursive: true });
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  }

  return manifest;
}

const manifest = extractV35Assets();
const relativeSource = relative(repoRoot, sourcePath);
console.log(`Extracted ${manifest.extractedAssetCount} assets (${manifest.extractedAssetBytes} bytes) from ${relativeSource}`);
