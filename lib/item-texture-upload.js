import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { bumpSpritesheetVersion, getSpritesheetVersion, setSpritesheetVersion } from './spritesheet-version';
import { validateData } from '../scripts/validate-data.mjs';

const APP_ROOT = process.cwd();
const PUBLIC_DIR = path.join(APP_ROOT, 'public');
const SPRITESHEET_DIR = path.join(PUBLIC_DIR, 'spritesheets');
const DATA_DIR = path.join(APP_ROOT, 'data');
const WORK_DIR = path.join(DATA_DIR, 'spritesheet-uploads');
const BACKUP_DIR = path.join(DATA_DIR, 'spritesheet-backups');
const IMPORT_SCRIPT = path.join(APP_ROOT, 'scripts', 'spritesheetmaker', 'import-mod-dump.js');
const IMPORT_TIMEOUT_MS = 180_000;
const KEEP_BACKUPS = 3;

const CORE_FILES = [
    'itemsheet.webp',
    'itemsheet-anim.webp',
    '_itemsheet.css',
    '_itemsheet-anim.css',
    'itemsheet-positions.json',
    'itemsheet-map.json',
];
const SWAP_NAMES = [...CORE_FILES, 'textures'];

export class ItemTextureUploadError extends Error {
    constructor(message, status = 400) {
        super(message);
        this.name = 'ItemTextureUploadError';
        this.status = status;
    }
}

function stageStamp() {
    const now = new Date();
    const pad = (n, width = 2) => String(n).padStart(width, '0');
    const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}-${pad(now.getUTCMilliseconds(), 3)}`;
    return `${stamp}-${crypto.randomBytes(3).toString('hex')}`;
}

async function exists(file) {
    try {
        await fs.access(file);
        return true;
    } catch {
        return false;
    }
}

function parseManifest(buffer) {
    let manifest;
    try {
        manifest = JSON.parse(buffer.toString('utf8'));
    } catch {
        throw new ItemTextureUploadError('itemsheet-manifest.json is not valid JSON.');
    }
    if (!manifest || typeof manifest !== 'object' || !Array.isArray(manifest.entries) || manifest.entries.length === 0) {
        throw new ItemTextureUploadError('itemsheet-manifest.json has no entries.');
    }
    if (typeof manifest.mainSheet !== 'string' || !manifest.mainSheet) {
        throw new ItemTextureUploadError('itemsheet-manifest.json is missing mainSheet.');
    }
    return manifest;
}

function runImporter(dumpDir, outputDir) {
    return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [IMPORT_SCRIPT, dumpDir, '--force'], {
            cwd: APP_ROOT,
            env: { ...process.env, STS_SPRITESHEET_OUTPUT_DIR: outputDir },
            windowsHide: true,
        });
        let stdout = '';
        let stderr = '';
        let settled = false;
        const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            try {
                child.kill();
            } catch {
                // already exited
            }
            reject(new ItemTextureUploadError('Spritesheet import timed out.', 500));
        }, IMPORT_TIMEOUT_MS);
        child.stdout.on('data', (chunk) => {
            stdout += chunk.toString();
            if (stdout.length > 200_000) stdout = stdout.slice(-200_000);
        });
        child.stderr.on('data', (chunk) => {
            stderr += chunk.toString();
            if (stderr.length > 200_000) stderr = stderr.slice(-200_000);
        });
        child.on('error', (err) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(new ItemTextureUploadError(`Could not start spritesheet import: ${err.message}`, 500));
        });
        child.on('close', (code) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (code === 0) {
                resolve({ stdout, stderr });
                return;
            }
            const tail = stderr
                .trim()
                .split(/\r?\n/)
                .filter(Boolean)
                .slice(-6)
                .join(' ');
            reject(
                new ItemTextureUploadError(
                    `Spritesheet import failed${tail ? `: ${tail}` : ` (exit code ${code}).`}`,
                    400
                )
            );
        });
    });
}

async function versionStagedCss(outputDir, version) {
    const rewrite = (css) =>
        css.replace(/url\((["']?)\.\/(itemsheet(?:-anim)?\.webp)(?:\?[^)"']*)?\1\)/g, (_, quote, file) => {
            return `url(${quote}./${file}?v=${version}${quote})`;
        });
    for (const name of ['_itemsheet.css', '_itemsheet-anim.css']) {
        const file = path.join(outputDir, name);
        if (!(await exists(file))) continue;
        const css = await fs.readFile(file, 'utf8');
        await fs.writeFile(file, rewrite(css));
    }
}

async function backupCurrent(backupPath) {
    await fs.mkdir(backupPath, { recursive: true });
    const backedUp = new Set();
    for (const name of SWAP_NAMES) {
        const src = path.join(SPRITESHEET_DIR, name);
        if (!(await exists(src))) continue;
        await fs.cp(src, path.join(backupPath, name), { recursive: true });
        backedUp.add(name);
    }
    return backedUp;
}

async function restoreBackup(backupPath, backedUp) {
    for (const name of SWAP_NAMES) {
        const dest = path.join(SPRITESHEET_DIR, name);
        await fs.rm(dest, { recursive: true, force: true });
        if (!backedUp.has(name)) continue;
        const src = path.join(backupPath, name);
        if (await exists(src)) await fs.cp(src, dest, { recursive: true });
    }
}

async function swapIn(stagingOutputDir) {
    for (const name of SWAP_NAMES) {
        const src = path.join(stagingOutputDir, name);
        if (!(await exists(src))) continue;
        const dest = path.join(SPRITESHEET_DIR, name);
        await fs.rm(dest, { recursive: true, force: true });
        try {
            await fs.rename(src, dest);
        } catch {
            await fs.cp(src, dest, { recursive: true });
            await fs.rm(src, { recursive: true, force: true });
        }
    }
}

async function pruneBackups() {
    try {
        const names = (await fs.readdir(BACKUP_DIR)).sort().reverse();
        for (const old of names.slice(KEEP_BACKUPS)) {
            await fs.rm(path.join(BACKUP_DIR, old), { recursive: true, force: true });
        }
    } catch {
        // backups are best-effort housekeeping
    }
}

async function performUpload({ manifestBuffer, sheetBuffer, animSheetBuffer }) {
    const manifest = parseManifest(manifestBuffer);
    const stamp = stageStamp();
    const stageRoot = path.join(WORK_DIR, stamp);
    const dumpDir = path.join(stageRoot, 'dump');
    const outputDir = path.join(stageRoot, 'output');
    const backupPath = path.join(BACKUP_DIR, stamp);
    let backedUp = null;
    let swapStarted = false;
    const previousVersion = getSpritesheetVersion();
    let versionBumped = false;

    try {
        await fs.mkdir(dumpDir, { recursive: true });
        await fs.mkdir(outputDir, { recursive: true });
        await Promise.all([
            fs.writeFile(path.join(dumpDir, 'itemsheet-manifest.json'), manifestBuffer),
            fs.writeFile(path.join(dumpDir, 'itemsheet.png'), sheetBuffer),
            fs.writeFile(path.join(dumpDir, 'itemsheet-anim.png'), animSheetBuffer),
        ]);

        await runImporter(dumpDir, outputDir);

        const required = ['itemsheet.webp', 'itemsheet-map.json', 'itemsheet-positions.json', '_itemsheet.css'];
        for (const name of required) {
            if (!(await exists(path.join(outputDir, name)))) {
                throw new ItemTextureUploadError(`Spritesheet import did not produce ${name}.`, 400);
            }
        }

        const version = bumpSpritesheetVersion();
        versionBumped = true;
        await versionStagedCss(outputDir, version);

        backedUp = await backupCurrent(backupPath);
        swapStarted = true;
        await swapIn(outputDir);

        const validation = validateData(PUBLIC_DIR);
        if (validation.problems?.length) {
            const summary = validation.problems.slice(0, 5).join('; ');
            throw new ItemTextureUploadError(`Spritesheet validation failed: ${summary}`, 400);
        }

        let gifs = 0;
        try {
            gifs = (await fs.readdir(path.join(SPRITESHEET_DIR, 'textures'))).filter((f) => f.endsWith('.gif')).length;
        } catch {
            gifs = 0;
        }
        const tokens = new Set(manifest.entries.map((entry) => entry.token || entry.key)).size;
        await pruneBackups();
        return {
            version: Number.parseInt(version, 10) || version,
            entries: manifest.entries.length,
            tokens,
            gifs,
        };
    } catch (error) {
        if (swapStarted && backedUp) {
            try {
                await restoreBackup(backupPath, backedUp);
            } catch (restoreError) {
                console.error('[item-texture-upload] Failed to restore spritesheet backup:', restoreError);
            }
        }
        if (versionBumped) {
            try {
                setSpritesheetVersion(previousVersion);
            } catch (versionError) {
                console.error('[item-texture-upload] Failed to restore spritesheet version:', versionError);
            }
        }
        if (error instanceof ItemTextureUploadError) throw error;
        throw new ItemTextureUploadError(error?.message || 'Could not import item textures.', 500);
    } finally {
        await fs.rm(stageRoot, { recursive: true, force: true }).catch(() => {});
    }
}

let queue = Promise.resolve();

/**
 * Import an uploaded mod dump. Uploads are serialized so two moderators cannot
 * swap spritesheets at the same time.
 */
export function importItemTextureDump(payload) {
    const run = queue.then(() => performUpload(payload));
    queue = run.catch(() => {});
    return run;
}
