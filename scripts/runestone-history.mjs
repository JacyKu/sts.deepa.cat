import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deepEqualStable } from './item-history.mjs';
import { RUNESTONE_API_URL, normalizeRunestoneCards } from '../app/_src/utils/runestones.js';

// Archive helpers for Runestone cards. The current snapshot lives in
// public/items/runestones.json and every detected change is appended to
// public/items/runestone-history.json with complete before/after cards so the
// changes page can render the diffs without needing the old API state.

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const SNAPSHOT_TARGET = path.join(ROOT, 'public', 'items', 'runestones.json');
const HISTORY_TARGET = path.join(ROOT, 'public', 'items', 'runestone-history.json');
const BACKUPS_DIR = path.join(ROOT, 'data', 'runestone-backups');
const HISTORY_BACKUPS_KEPT = 10;
const MIN_CARDS = 100;

async function writeFileAtomic(target, contents) {
    const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(tmp, contents);
    try {
        await fs.rename(tmp, target);
    } catch {
        try {
            await fs.unlink(target);
        } catch {}
        try {
            await fs.rename(tmp, target);
        } catch {
            await fs.copyFile(tmp, target);
            await fs.rm(tmp, { force: true });
        }
    }
}

async function backupHistoryFile() {
    try {
        const existing = await fs.readFile(HISTORY_TARGET, 'utf8');
        if (!existing.trim()) return;
        await fs.mkdir(BACKUPS_DIR, { recursive: true });
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        await fs.writeFile(path.join(BACKUPS_DIR, `runestone-history-${stamp}.json`), existing);
        const backups = (await fs.readdir(BACKUPS_DIR))
            .filter((name) => name.startsWith('runestone-history-') && name.endsWith('.json'))
            .sort();
        for (const name of backups.slice(0, Math.max(0, backups.length - HISTORY_BACKUPS_KEPT))) {
            await fs.rm(path.join(BACKUPS_DIR, name), { force: true });
        }
    } catch {
        // First run (no history yet) or unreadable file.
    }
}

function loadHistory(raw) {
    if (!raw) return { updatedAt: null, runs: [] };
    try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return { updatedAt: null, runs: [] };
        return {
            updatedAt: parsed.updatedAt ?? null,
            runs: Array.isArray(parsed.runs) ? parsed.runs : [],
        };
    } catch {
        return { updatedAt: null, runs: [] };
    }
}

function parseSnapshot(raw) {
    if (!raw) return null;
    try {
        const parsed = JSON.parse(raw);
        const cards = Array.isArray(parsed)
            ? parsed
            : Array.isArray(parsed && parsed.cards)
              ? parsed.cards
              : null;
        if (!cards) return null;
        return cards.filter((card) => card && card.id != null);
    } catch {
        return null;
    }
}

function snapshotJson(cards, updatedAt) {
    return JSON.stringify({ updatedAt, cards });
}

// Compares the outgoing snapshot with a fresh card list and returns the next
// history JSON (null when nothing changed) plus a summary for logging.
export function mergeRunestoneHistory(historyRaw, currentCards, nextCards, now = new Date().toISOString()) {
    const history = loadHistory(historyRaw);
    const currentMap = new Map((currentCards || []).map((card) => [String(card.id), card]));
    const nextMap = new Map((nextCards || []).map((card) => [String(card.id), card]));

    const added = [];
    const removed = [];
    const changed = [];
    for (const [key, before] of currentMap) {
        const after = nextMap.get(key);
        if (!after) {
            removed.push(before);
        } else if (!deepEqualStable(before, after)) {
            changed.push({ id: after.id ?? before.id, before, after });
        }
    }
    for (const [key, after] of nextMap) {
        if (!currentMap.has(key)) added.push(after);
    }
    const byId = (a, b) => Number(a.id ?? a.before?.id ?? 0) - Number(b.id ?? b.before?.id ?? 0);
    added.sort(byId);
    removed.sort(byId);
    changed.sort(byId);

    const total = added.length + removed.length + changed.length;
    const summary = { added, removed, changed, total };
    if (total === 0) return { raw: null, summary, history };

    history.runs.unshift({
        at: now,
        cards: {
            added,
            removed,
            changed: changed.map(({ id, before, after }) => ({ id, before, after })),
        },
    });
    history.updatedAt = now;
    return { raw: JSON.stringify(history), summary, history };
}

export async function fetchRunestoneSnapshot() {
    const res = await fetch(RUNESTONE_API_URL, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw new Error(`Runestone API: HTTP ${res.status}`);
    const payload = await res.json();
    const cards = normalizeRunestoneCards(payload);
    if (cards.length < MIN_CARDS) {
        throw new Error(`Runestone API returned only ${cards.length} cards (expected at least ${MIN_CARDS})`);
    }
    return cards;
}

export async function updateRunestoneData({
    dryRun = false,
    log = console,
    now = new Date().toISOString(),
} = {}) {
    let snapshotRaw = null;
    try {
        snapshotRaw = await fs.readFile(SNAPSHOT_TARGET, 'utf8');
    } catch {
        snapshotRaw = null;
    }
    let historyRaw = null;
    try {
        historyRaw = await fs.readFile(HISTORY_TARGET, 'utf8');
    } catch {
        historyRaw = null;
    }

    log.info?.(`[runestones-update] fetching ${RUNESTONE_API_URL}`);
    const nextCards = await fetchRunestoneSnapshot();
    const currentCards = parseSnapshot(snapshotRaw);

    if (!currentCards) {
        log.info?.(`[runestones-update] recording baseline snapshot with ${nextCards.length} cards`);
        if (!dryRun) {
            await writeFileAtomic(SNAPSHOT_TARGET, snapshotJson(nextCards, now));
            if (!historyRaw) {
                await writeFileAtomic(HISTORY_TARGET, JSON.stringify({ updatedAt: now, runs: [] }));
            }
        }
        return { added: [], removed: [], changed: [], total: 0, baseline: true };
    }

    const { raw: historyNext, summary } = mergeRunestoneHistory(historyRaw, currentCards, nextCards, now);
    if (summary.total === 0) {
        log.info?.('[runestones-update] no Runestone changes detected - history left unchanged');
        return summary;
    }

    log.info?.(
        `[runestones-update] archived ${summary.added.length} added, ${summary.changed.length} changed, ${summary.removed.length} removed`
    );
    if (dryRun) {
        log.info?.('[runestones-update] dry run - not writing');
        return summary;
    }

    if (historyNext) {
        await backupHistoryFile();
        await writeFileAtomic(HISTORY_TARGET, historyNext);
    }
    await writeFileAtomic(SNAPSHOT_TARGET, snapshotJson(nextCards, now));
    log.info?.(
        `[runestones-update] wrote ${path.relative(process.cwd(), SNAPSHOT_TARGET)} and runestone-history.json`
    );
    return summary;
}

export const RUNESTONE_ITEMS_DIR = path.join(ROOT, 'public', 'items');
