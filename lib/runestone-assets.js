import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { readZipEntries } from './zip-reader.js';
import { getDb, getSiteSetting, setSiteSetting } from './sts-builds.js';

const SETTINGS_VERSION = 'runestone.assetVersion';
const SETTINGS_POSITIONS = 'runestone.cardPositions';
const DEFAULT_VARIANT = 0;
const CONCURRENCY = 6;

export const DEFAULT_MONU_FILES_URL =
    'https://files.playmonumenta.com/resource-packs/runestone/RunestonesTCGPack_v1.2.1.zip';

export const ART_DIMENSIONS = Object.freeze({ width: 536, height: 416 });
export const FULL_ART_DIMENSIONS = Object.freeze({ width: 640, height: 960 });
export const ALT_LABEL_MAX = 60;
export const ALT_FILE_MAX_BYTES = 15 * 1024 * 1024;
export const DEFAULT_CROP = Object.freeze({
    x: 18 / 304,
    y: 18 / 416,
    width: 268 / 304,
    height: 208 / 416,
});

export class RunestoneAssetError extends Error {
    constructor(message, status = 400) {
        super(message);
        this.name = 'RunestoneAssetError';
        this.status = status;
    }
}

function paths() {
    const root = process.cwd();
    const publicRoot = path.join(root, 'public', 'runestone-cards');
    const dataRoot = path.join(root, 'data', 'runestone-pack');
    return {
        root,
        publicRoot,
        artDir: path.join(publicRoot, 'art'),
        altsDir: path.join(publicRoot, 'alts'),
        costDir: path.join(publicRoot, 'cost'),
        backPath: path.join(publicRoot, 'back', 'card-back.png'),
        dataRoot,
        sourceAtlasDir: path.join(dataRoot, 'atlas'),
        metaPath: path.join(dataRoot, 'meta.json'),
    };
}

const altDb = getDb();
altDb.exec(`
  CREATE TABLE IF NOT EXISTS runestone_card_alts (
    id TEXT PRIMARY KEY,
    card_id INTEGER NOT NULL,
    label TEXT,
    file TEXT NOT NULL,
    full_card INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_by TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_runestone_card_alts_card ON runestone_card_alts (card_id);
`);

function serializeAlt(row) {
    return {
        id: row.id,
        cardId: Number(row.card_id),
        label: row.label || '',
        file: row.file,
        url: `/runestone-cards/alts/${row.file}`,
        fullCard: row.full_card === 1,
        sortOrder: Number(row.sort_order) || 0,
        createdAt: row.created_at,
    };
}

export function listRunestoneAlts({ cardId = null } = {}) {
    const rows =
        cardId != null
            ? altDb
                  .prepare('SELECT * FROM runestone_card_alts WHERE card_id = ? ORDER BY sort_order, created_at, id')
                  .all(Number(cardId))
            : altDb.prepare('SELECT * FROM runestone_card_alts ORDER BY card_id, sort_order, created_at, id').all();
    return rows.map(serializeAlt);
}

export function getRunestoneAltUrlMap() {
    const map = new Map();
    for (const alt of listRunestoneAlts()) {
        if (!map.has(alt.cardId)) map.set(alt.cardId, []);
        map.get(alt.cardId).push(alt);
    }
    return map;
}

function readJsonSetting(key, fallback) {
    try {
        const raw = getSiteSetting(key);
        if (!raw) return fallback;
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch {
        return fallback;
    }
}

export function getRunestoneAssetVersion() {
    return String(getSiteSetting(SETTINGS_VERSION, '1'));
}

export function bumpAssetVersion() {
    const current = getRunestoneAssetVersion();
    const numeric = Number(current);
    const next = Number.isFinite(numeric) ? String(Math.floor(numeric) + 1) : String(Date.now());
    setSiteSetting(SETTINGS_VERSION, next);
    return next;
}

function getPositions() {
    return readJsonSetting(SETTINGS_POSITIONS, {});
}

async function readPackMeta() {
    try {
        const raw = await fs.readFile(paths().metaPath, 'utf8');
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
        return null;
    }
}

async function writeAtomic(filePath, data) {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    const temp = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
    await fs.writeFile(temp, data);
    try {
        await fs.rename(temp, filePath);
    } catch {
        try {
            await fs.unlink(filePath);
        } catch {}
        try {
            await fs.rename(temp, filePath);
        } catch {
            try {
                await fs.copyFile(temp, filePath);
            } catch {
                await fs.writeFile(filePath, data);
            }
        }
    } finally {
        try {
            await fs.rm(temp, { force: true });
        } catch {}
    }
}

function clamp01(value) {
    return Math.min(1, Math.max(0, value));
}

function normalizeCrop(crop) {
    const source = crop && typeof crop === 'object' ? crop : DEFAULT_CROP;
    const x = Number(source.x);
    const y = Number(source.y);
    const width = Number(source.width);
    const height = Number(source.height);
    if (![x, y, width, height].every(Number.isFinite)) {
        throw new RunestoneAssetError('Crop coordinates must be numbers.', 400);
    }
    if (x < -1e-6 || y < -1e-6 || width <= 0 || height <= 0 || width > 1.000001 || height > 1.000001) {
        throw new RunestoneAssetError('Crop coordinates are out of bounds.', 400);
    }
    let nx = clamp01(x);
    let ny = clamp01(y);
    let nw = Math.min(1, Math.max(0.01, width));
    let nh = Math.min(1, Math.max(0.01, height));
    if (nx + nw > 1) nx = Math.max(0, 1 - nw);
    if (ny + nh > 1) ny = Math.max(0, 1 - nh);
    return {
        x: Math.round(nx * 1e6) / 1e6,
        y: Math.round(ny * 1e6) / 1e6,
        width: Math.round(nw * 1e6) / 1e6,
        height: Math.round(nh * 1e6) / 1e6,
    };
}

function cropToPixels(crop, width, height) {
    let cropWidth = Math.min(width, Math.max(1, Math.round(crop.width * width)));
    let cropHeight = Math.min(height, Math.max(1, Math.round(crop.height * height)));
    let left = Math.min(width - cropWidth, Math.max(0, Math.round(crop.x * width)));
    let top = Math.min(height - cropHeight, Math.max(0, Math.round(crop.y * height)));
    return { left, top, width: cropWidth, height: cropHeight };
}

async function renderArtBuffer(atlasBuffer, sourceWidth, sourceHeight, crop) {
    const rect = cropToPixels(crop, sourceWidth, sourceHeight);
    return sharp(atlasBuffer)
        .extract(rect)
        .resize(ART_DIMENSIONS.width, ART_DIMENSIONS.height, { fit: 'fill' })
        .webp({ quality: 90 })
        .toBuffer();
}

async function mapLimit(items, limit, worker) {
    const results = new Array(items.length);
    let cursor = 0;
    const runners = Array.from({ length: Math.min(limit, items.length) || 0 }, async () => {
        while (true) {
            const index = cursor;
            cursor += 1;
            if (index >= items.length) return;
            results[index] = await worker(items[index], index);
        }
    });
    await Promise.all(runners);
    return results;
}

function resolveAtlasEntry(entries, namespace, model, id, variant) {
    const rawRef = model?.textures?.card;
    const ref = typeof rawRef === 'string' ? rawRef : `item/tcg/cards/atlas/${id}_variant_${variant}_atlas`;
    const clean = ref.replace(/^#/, '');
    if (!clean) return null;
    let ns = namespace;
    let texture = clean;
    const colon = clean.indexOf(':');
    if (colon !== -1) {
        ns = clean.slice(0, colon);
        texture = clean.slice(colon + 1);
    }
    const candidates = [
        `assets/${ns}/textures/${texture}.png`,
        `assets/${ns}/textures/${texture}`,
        `assets/minecraft/textures/${texture}.png`,
        `assets/minecraft/textures/${texture}`,
    ];
    return candidates.find((candidate) => entries.has(candidate)) || null;
}

function readPackInfo(entries) {
    const entryName = [...entries.keys()]
        .filter((name) => /(?:^|\/)pack\.mcmeta$/.test(name))
        .sort((a, b) => a.length - b.length)[0];
    if (!entryName) return { description: '', packFormat: null };
    try {
        const raw = entries
            .get(entryName)
            .toString('utf8')
            .replace(/^\uFEFF/, '');
        const json = JSON.parse(raw);
        const rawDescription = json?.pack?.description ?? json?.description ?? '';
        const description =
            typeof rawDescription === 'string'
                ? rawDescription
                : typeof rawDescription?.text === 'string'
                  ? rawDescription.text
                  : '';
        return {
            description: description
                .replace(/\u00a7./g, '')
                .replace(/\s+/g, ' ')
                .trim(),
            packFormat: json?.pack?.pack_format ?? json?.pack_format ?? null,
        };
    } catch {
        return { description: '', packFormat: null };
    }
}

function findBackEntry(entries) {
    const names = [...entries.keys()];
    return (
        names.find((name) => /textures\/item\/tcg\/cards\/card_backs\/paperbox_r1_back\.png$/i.test(name)) ||
        names.find((name) => /textures\/item\/tcg\/cards\/card_backs\/[^/]+\.png$/i.test(name)) ||
        null
    );
}

function findCostEntries(entries) {
    const out = [];
    for (const name of entries.keys()) {
        const match = name.match(/^assets\/[^/]+\/textures\/item\/tcg\/cards\/cost\/([A-Za-z0-9_-]+)\.png$/);
        if (match) out.push({ entryName: name, file: `${match[1]}.png` });
    }
    return out.sort((a, b) => a.file.localeCompare(b.file));
}

async function renderBackBuffer(backBuffer) {
    const meta = await sharp(backBuffer).metadata();
    let pipeline = sharp(backBuffer);
    if (meta.width === 512 && meta.height === 512) {
        pipeline = pipeline.extract({ left: 0, top: 0, width: 320, height: 480 });
    }
    return pipeline.resize(320, 480, { fit: 'fill' }).png().toBuffer();
}

export function monuFilesUrl() {
    return process.env.STS_MONU_FILES_URL || DEFAULT_MONU_FILES_URL;
}

function describeMonuFiles() {
    return {
        url: monuFilesUrl(),
        usesDefaultUrl: !process.env.STS_MONU_FILES_URL,
    };
}

export async function getRunestoneStatus() {
    const meta = await readPackMeta();
    const sources = {};
    if (meta?.cards && typeof meta.cards === 'object') {
        for (const [id, card] of Object.entries(meta.cards)) {
            if (Array.isArray(card?.variants)) {
                sources[id] = card.variants.map((variant) => ({
                    variant: variant.variant,
                    width: variant.width,
                    height: variant.height,
                }));
            }
        }
    }
    return {
        version: getRunestoneAssetVersion(),
        meta: meta
            ? {
                  description: meta.pack?.description || '',
                  packFormat: meta.pack?.packFormat ?? null,
                  importedAt: meta.pack?.importedAt || null,
                  source: meta.pack?.source || '',
                  cardCount: meta.totals?.cards || 0,
                  variantCount: meta.totals?.variants || 0,
                  costCount: meta.totals?.costs || 0,
                  backUpdated: Boolean(meta.totals?.backUpdated),
              }
            : null,
        sources,
        positions: getPositions(),
        alts: listRunestoneAlts(),
        defaultCrop: DEFAULT_CROP,
        monuFiles: describeMonuFiles(),
    };
}

export async function importRunestonePack(buffer, { sourceName = 'upload.zip' } = {}) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        throw new RunestoneAssetError('The uploaded texturepack is empty.', 400);
    }
    let entries;
    try {
        entries = readZipEntries(buffer);
    } catch (error) {
        throw new RunestoneAssetError(`Could not read Runestone texturepack: ${error.message}`, 400);
    }

    const modelEntries = [];
    for (const name of entries.keys()) {
        const match = name.match(/^assets\/([^/]+)\/models\/item\/cards_auto\/(\d+)_variant_(\d+)_atlas\.json$/);
        if (!match) continue;
        const namespace = match[1];
        const id = Number(match[2]);
        const variant = Number(match[3]);
        let model;
        try {
            model = JSON.parse(
                entries
                    .get(name)
                    .toString('utf8')
                    .replace(/^\uFEFF/, '')
            );
        } catch {
            throw new RunestoneAssetError(`Card model ${name} is not valid JSON.`, 400);
        }
        const atlasEntry = resolveAtlasEntry(entries, namespace, model, id, variant);
        if (!atlasEntry) {
            throw new RunestoneAssetError(`Card ${id} variant ${variant} has no atlas texture in the pack.`, 400);
        }
        modelEntries.push({ id, variant, atlasEntry });
    }
    if (modelEntries.length === 0) {
        throw new RunestoneAssetError('No Runestone card atlases were found in this texturepack.', 400);
    }

    const resolvedModels = await mapLimit(modelEntries, CONCURRENCY, async (item) => {
        const atlasBuffer = entries.get(item.atlasEntry);
        const metadata = await sharp(atlasBuffer).metadata();
        if (!metadata.width || !metadata.height) {
            throw new RunestoneAssetError(`Could not read dimensions of atlas ${item.atlasEntry}.`, 400);
        }
        return { ...item, width: metadata.width, height: metadata.height };
    });

    resolvedModels.sort((a, b) => a.id - b.id || a.variant - b.variant);
    const cards = new Map();
    for (const item of resolvedModels) {
        if (!cards.has(item.id)) cards.set(item.id, new Map());
        cards.get(item.id).set(item.variant, item);
    }

    const packInfo = readPackInfo(entries);
    const positions = getPositions();
    const filePaths = paths();
    const stamp = `${Date.now()}-${process.pid}`;
    const stagingDir = path.join(filePaths.dataRoot, `atlas-staging-${stamp}`);
    await fs.mkdir(stagingDir, { recursive: true });
    let stagingCommitted = false;

    try {
        const metaCards = {};
        const artRequests = [];
        const sortedIds = [...cards.keys()].sort((a, b) => a - b);
        for (const id of sortedIds) {
            const variantsMap = cards.get(id);
            const variantNumbers = [...variantsMap.keys()].sort((a, b) => a - b);
            const variantRecords = [];
            for (const variant of variantNumbers) {
                const item = variantsMap.get(variant);
                const fileName = `${id}_variant_${variant}_atlas.png`;
                await fs.writeFile(path.join(stagingDir, fileName), entries.get(item.atlasEntry));
                variantRecords.push({ variant, file: fileName, width: item.width, height: item.height });
            }
            metaCards[String(id)] = { variants: variantRecords };

            const override = positions?.[String(id)];
            const overrideVariant = override ? Number(override.variant) : NaN;
            const selectedVariant = variantsMap.has(overrideVariant)
                ? overrideVariant
                : variantsMap.has(DEFAULT_VARIANT)
                  ? DEFAULT_VARIANT
                  : variantNumbers[0];
            const selected = variantsMap.get(selectedVariant);
            let crop = DEFAULT_CROP;
            if (override) {
                try {
                    crop = normalizeCrop(override);
                } catch {
                    crop = DEFAULT_CROP;
                }
            }
            artRequests.push({
                id,
                atlasEntry: selected.atlasEntry,
                width: selected.width,
                height: selected.height,
                crop,
            });
        }

        const artOutputs = await mapLimit(artRequests, CONCURRENCY, async (request) => {
            const buffer = await renderArtBuffer(
                entries.get(request.atlasEntry),
                request.width,
                request.height,
                request.crop
            );
            return { id: request.id, buffer };
        });

        const costEntries = findCostEntries(entries);
        const costOutputs = await mapLimit(costEntries, CONCURRENCY, async ({ entryName, file }) => {
            const output = await sharp(entries.get(entryName)).resize(128, 128, { fit: 'fill' }).png().toBuffer();
            return { file, buffer: output };
        });

        let backOutput = null;
        const backEntry = findBackEntry(entries);
        if (backEntry) {
            backOutput = await renderBackBuffer(entries.get(backEntry));
        }

        await mapLimit(artOutputs, 4, async ({ id, buffer }) => {
            await writeAtomic(path.join(filePaths.artDir, `${id}.webp`), buffer);
        });
        await mapLimit(costOutputs, 4, async ({ file, buffer }) => {
            await writeAtomic(path.join(filePaths.costDir, file), buffer);
        });
        if (backOutput) await writeAtomic(filePaths.backPath, backOutput);

        await fs.rm(filePaths.sourceAtlasDir, { recursive: true, force: true });
        await fs.rename(stagingDir, filePaths.sourceAtlasDir);
        stagingCommitted = true;

        const meta = {
            pack: {
                description: packInfo.description,
                packFormat: packInfo.packFormat,
                importedAt: new Date().toISOString(),
                source: sourceName,
            },
            cards: metaCards,
            totals: {
                cards: cards.size,
                variants: resolvedModels.length,
                costs: costOutputs.length,
                backUpdated: Boolean(backOutput),
            },
        };
        await writeAtomic(filePaths.metaPath, Buffer.from(JSON.stringify(meta, null, 2), 'utf8'));
        bumpAssetVersion();
        return await getRunestoneStatus();
    } finally {
        if (!stagingCommitted) {
            await fs.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
        }
    }
}

export async function importRunestonePackFromMonuFiles() {
    const sourceUrl = monuFilesUrl();
    let response;
    try {
        response = await fetch(sourceUrl, {
            cache: 'no-store',
            signal: AbortSignal.timeout(30000),
        });
    } catch (error) {
        throw new RunestoneAssetError(`Could not fetch Monu files pack: ${error.message}`, 502);
    }
    const maxBytes = 80 * 1024 * 1024;
    const contentLength = Number(response.headers.get('content-length') || 0);
    if (contentLength > maxBytes) {
        throw new RunestoneAssetError('That Monu files pack is too large.', 413);
    }
    if (!response.ok) {
        throw new RunestoneAssetError(`Monu files returned HTTP ${response.status}.`, 502);
    }
    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength > maxBytes) {
        throw new RunestoneAssetError('That Monu files pack is too large.', 413);
    }
    const sourceName = sourceUrl.split('/').pop()?.split('?')[0] || 'monu-files.zip';
    return importRunestonePack(Buffer.from(arrayBuffer), { sourceName });
}

export async function createRunestoneAlt({ cardId, label = '', fullCard = false, buffer, createdBy = null }) {
    const id = Number(cardId);
    if (!Number.isInteger(id) || id <= 0) throw new RunestoneAssetError('Invalid card id.', 400);
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        throw new RunestoneAssetError('Choose an image to upload.', 400);
    }
    if (buffer.length > ALT_FILE_MAX_BYTES) {
        throw new RunestoneAssetError('That image is too large.', 413);
    }
    const cleanLabel = String(label || '')
        .trim()
        .slice(0, ALT_LABEL_MAX);
    const isFullCard = fullCard === true || fullCard === '1' || fullCard === 'true';
    const dimensions = isFullCard ? FULL_ART_DIMENSIONS : ART_DIMENSIONS;
    let output;
    try {
        output = await sharp(buffer)
            .rotate()
            .resize(dimensions.width, dimensions.height, { fit: 'cover' })
            .webp({ quality: 90 })
            .toBuffer();
    } catch {
        throw new RunestoneAssetError('That file is not a valid image.', 400);
    }
    const altId = crypto.randomUUID();
    const file = `${altId}.webp`;
    const nextOrder =
        altDb
            .prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM runestone_card_alts WHERE card_id = ?')
            .get(id)?.next || 0;
    await writeAtomic(path.join(paths().altsDir, file), output);
    try {
        altDb
            .prepare(
                `INSERT INTO runestone_card_alts (id, card_id, label, file, full_card, sort_order, created_by)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`
            )
            .run(altId, id, cleanLabel, file, isFullCard ? 1 : 0, nextOrder, createdBy);
    } catch (error) {
        await fs.rm(path.join(paths().altsDir, file), { force: true }).catch(() => {});
        throw error;
    }
    const version = bumpAssetVersion();
    const row = altDb.prepare('SELECT * FROM runestone_card_alts WHERE id = ?').get(altId);
    return { alt: serializeAlt(row), version };
}

export async function deleteRunestoneAlt(altId) {
    const id = String(altId || '').trim();
    if (!id) throw new RunestoneAssetError('Missing alt art id.', 400);
    const row = altDb.prepare('SELECT * FROM runestone_card_alts WHERE id = ?').get(id);
    if (!row) throw new RunestoneAssetError('That alt art was not found.', 404);
    altDb.prepare('DELETE FROM runestone_card_alts WHERE id = ?').run(id);
    await fs.rm(path.join(paths().altsDir, path.basename(row.file || '')), { force: true }).catch(() => {});
    const version = bumpAssetVersion();
    return { ok: true, deleted: serializeAlt(row), version };
}

export async function getSourceAtlas(cardId, variant) {
    const meta = await readPackMeta();
    if (!meta) throw new RunestoneAssetError('Import a Runestone texturepack first.', 404);
    const card = meta.cards?.[String(cardId)];
    if (!card?.variants?.length) throw new RunestoneAssetError('Card image source was not found.', 404);
    let entry;
    if (variant === undefined || variant === null || variant === '') {
        entry = card.variants.find((item) => item.variant === DEFAULT_VARIANT) || card.variants[0];
    } else {
        entry = card.variants.find((item) => item.variant === Number(variant));
    }
    if (!entry) throw new RunestoneAssetError('That card variant was not found in the imported pack.', 404);
    const fileName = path.basename(entry.file || '');
    const buffer = await fs.readFile(path.join(paths().sourceAtlasDir, fileName)).catch(() => null);
    if (!buffer)
        throw new RunestoneAssetError('Stored source atlas is missing. Re-import the Runestone texturepack.', 404);
    return { buffer, width: entry.width, height: entry.height, variant: entry.variant };
}

export async function saveCardPosition({ cardId, variant, x, y, width, height }) {
    const id = Number(cardId);
    if (!Number.isInteger(id) || id <= 0) throw new RunestoneAssetError('Invalid card id.', 400);
    const meta = await readPackMeta();
    const card = meta?.cards?.[String(id)];
    if (!card?.variants?.length) {
        throw new RunestoneAssetError('Import a Runestone texturepack before adjusting card images.', 409);
    }
    const variantNumbers = card.variants.map((item) => item.variant);
    let selectedVariant;
    if (variant === undefined || variant === null || variant === '') {
        const current = getPositions()[String(id)];
        const currentVariant = current ? Number(current.variant) : NaN;
        selectedVariant = variantNumbers.includes(currentVariant)
            ? currentVariant
            : variantNumbers.includes(DEFAULT_VARIANT)
              ? DEFAULT_VARIANT
              : variantNumbers[0];
    } else {
        selectedVariant = Number(variant);
        if (!variantNumbers.includes(selectedVariant)) {
            throw new RunestoneAssetError('That variant was not found in the imported pack.', 400);
        }
    }
    const crop = normalizeCrop({ x, y, width, height });
    const entry = card.variants.find((item) => item.variant === selectedVariant);
    const fileName = path.basename(entry.file || '');
    const atlasBuffer = await fs.readFile(path.join(paths().sourceAtlasDir, fileName)).catch(() => null);
    if (!atlasBuffer) {
        throw new RunestoneAssetError('Stored source atlas is missing. Re-import the Runestone texturepack.', 409);
    }
    const artBuffer = await renderArtBuffer(atlasBuffer, entry.width, entry.height, crop);
    await writeAtomic(path.join(paths().artDir, `${id}.webp`), artBuffer);
    const positions = getPositions();
    const position = { variant: selectedVariant, ...crop };
    positions[String(id)] = position;
    setSiteSetting(SETTINGS_POSITIONS, JSON.stringify(positions));
    const version = bumpAssetVersion();
    return { cardId: id, position, version };
}

export async function resetCardPosition(cardId) {
    const id = Number(cardId);
    if (!Number.isInteger(id) || id <= 0) throw new RunestoneAssetError('Invalid card id.', 400);
    const meta = await readPackMeta();
    const card = meta?.cards?.[String(id)];
    if (!card?.variants?.length) {
        throw new RunestoneAssetError('Import a Runestone texturepack before adjusting card images.', 409);
    }
    const variantNumbers = card.variants.map((item) => item.variant);
    const selectedVariant = variantNumbers.includes(DEFAULT_VARIANT) ? DEFAULT_VARIANT : variantNumbers[0];
    const entry = card.variants.find((item) => item.variant === selectedVariant);
    const fileName = path.basename(entry.file || '');
    const atlasBuffer = await fs.readFile(path.join(paths().sourceAtlasDir, fileName)).catch(() => null);
    if (!atlasBuffer) {
        throw new RunestoneAssetError('Stored source atlas is missing. Re-import the Runestone texturepack.', 409);
    }
    const artBuffer = await renderArtBuffer(atlasBuffer, entry.width, entry.height, DEFAULT_CROP);
    await writeAtomic(path.join(paths().artDir, `${id}.webp`), artBuffer);
    const positions = getPositions();
    delete positions[String(id)];
    setSiteSetting(SETTINGS_POSITIONS, JSON.stringify(positions));
    const version = bumpAssetVersion();
    return { cardId: id, position: null, version };
}
