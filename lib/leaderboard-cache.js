// Snapshot of every Monumenta leaderboard, kept in its own SQLite file so the
// player search can answer "which leaderboards is this name on?" without
// scanning ~2,800 pages on every request. The snapshot is refreshed in the
// background (see instrumentation.js) once it gets older than
// STS_LEADERBOARD_CACHE_HOURS (default 24 hours).
//
// Keeping it out of the builds database means the builds DB (and its R2
// backups) do not grow by the ~280k score rows.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import Database from 'better-sqlite3';

const CACHE_DB = process.env.STS_LEADERBOARD_CACHE_DB || path.join(process.cwd(), 'data', 'leaderboard-cache.db');
const API_URL = 'https://api.playmonumenta.com';
const PAGE_SIZE = 100; // the API caps this at 100
const PAGE_CONCURRENCY = 6;
const REQUEST_TIMEOUT_MS = 20000;
const DEFAULT_REFRESH_HOURS = 24;
const HISTORY_DAYS = Math.min(365, Math.max(2, Number(process.env.STS_LEADERBOARD_HISTORY_DAYS) || 30));

let cacheDb = null;
let refreshPromise = null;
const snapshotMapCache = new Map();

function getCacheDb() {
    if (cacheDb) return cacheDb;
    fs.mkdirSync(path.dirname(CACHE_DB), { recursive: true });
    cacheDb = new Database(CACHE_DB);
    cacheDb.pragma('journal_mode = WAL');
    cacheDb.exec(`
        CREATE TABLE IF NOT EXISTS boards (
            objective TEXT PRIMARY KEY,
            display_name TEXT NOT NULL,
            category TEXT,
            total INTEGER NOT NULL,
            refreshed_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS scores (
            objective TEXT NOT NULL,
            name TEXT NOT NULL,
            score TEXT NOT NULL,
            rank INTEGER NOT NULL,
            PRIMARY KEY (objective, rank)
        );
        CREATE INDEX IF NOT EXISTS idx_scores_name ON scores (name COLLATE NOCASE);
        CREATE TABLE IF NOT EXISTS state (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            started_at TEXT,
            last_completed_at TEXT,
            running INTEGER NOT NULL DEFAULT 0,
            last_error TEXT,
            boards_ok INTEGER NOT NULL DEFAULT 0,
            boards_failed INTEGER NOT NULL DEFAULT 0,
            score_count INTEGER NOT NULL DEFAULT 0,
            player_count INTEGER NOT NULL DEFAULT 0
        );
        INSERT OR IGNORE INTO state (id) VALUES (1);
        CREATE TABLE IF NOT EXISTS rank_snapshots (
            day TEXT NOT NULL,
            objective TEXT NOT NULL,
            ranks BLOB NOT NULL,
            PRIMARY KEY (day, objective)
        );
        CREATE TABLE IF NOT EXISTS minecraft_uuid_names (
            uuid TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            source TEXT,
            resolved_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
    `);

    // Older cache files predate the unique-player count. Add the column and
    // backfill it once from the existing snapshot.
    const stateColumns = cacheDb.prepare('PRAGMA table_info(state)').all();
    if (!stateColumns.some((column) => column.name === 'player_count')) {
        cacheDb.exec('ALTER TABLE state ADD COLUMN player_count INTEGER NOT NULL DEFAULT 0');
        const state = cacheDb.prepare('SELECT last_completed_at FROM state WHERE id = 1').get();
        if (state && state.last_completed_at) {
            const players = cacheDb
                .prepare('SELECT COUNT(DISTINCT name COLLATE NOCASE) AS c FROM scores')
                .get().c;
            cacheDb.prepare('UPDATE state SET player_count = ? WHERE id = 1').run(players);
        }
    }
    return cacheDb;
}

async function fetchJson(url) {
    let lastError = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
            const response = await fetch(url, {
                cache: 'no-store',
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            });
            if (!response.ok) throw new Error(`Monumenta API ${response.status}`);
            return await response.json();
        } catch (error) {
            lastError = error;
            if (attempt < 2) {
                await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
            }
        }
    }
    throw lastError || new Error('Request failed');
}

// Fetch every page of one board and replace its rows in a single transaction.
// Pages are fetched with a small worker pool; the API has no larger page size.
async function refreshBoard(database, board) {
    const url = (page) =>
        `${API_URL}/leaderboards/${encodeURIComponent(board.objective)}?page=${page}&limit=${PAGE_SIZE}`;
    const first = await fetchJson(url(1));
    const total = Number(first.total) || 0;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const rows = Array.isArray(first.scores) ? [...first.scores] : [];

    let nextPage = 2;
    const workers = Array.from({ length: Math.min(PAGE_CONCURRENCY, Math.max(0, totalPages - 1)) }, async () => {
        for (;;) {
            const page = nextPage;
            nextPage += 1;
            if (page > totalPages) return;
            const data = await fetchJson(url(page));
            if (Array.isArray(data.scores)) rows.push(...data.scores);
        }
    });
    await Promise.all(workers);

    const insert = database.prepare('INSERT OR REPLACE INTO scores (objective, name, score, rank) VALUES (?, ?, ?, ?)');
    const write = database.transaction(() => {
        database.prepare('DELETE FROM scores WHERE objective = ?').run(board.objective);
        for (const row of rows) {
            if (!row || typeof row.name !== 'string') continue;
            const rank = Number(row.rank);
            if (!Number.isFinite(rank)) continue;
            insert.run(board.objective, row.name, String(row.score ?? ''), rank);
        }
        database
            .prepare(
                `INSERT OR REPLACE INTO boards
                 (objective, display_name, category, total, refreshed_at)
                 VALUES (?, ?, ?, ?, ?)`
            )
            .run(
                board.objective,
                board.displayName || board.objective,
                board.category || null,
                total,
                new Date().toISOString()
            );
    });
    write();
    return rows.length;
}

function todayUtc() {
    return new Date().toISOString().slice(0, 10);
}

function saveDailySnapshot(database) {
    const day = todayUtc();
    const objectives = database
        .prepare('SELECT objective FROM boards ORDER BY objective')
        .all()
        .map((row) => row.objective);
    if (objectives.length === 0) return;

    const byObjective = new Map();
    for (const row of database.prepare('SELECT objective, name, rank FROM scores ORDER BY objective, rank').all()) {
        if (!row.objective || typeof row.name !== 'string' || !row.name) continue;
        let entries = byObjective.get(row.objective);
        if (!entries) {
            entries = [];
            byObjective.set(row.objective, entries);
        }
        entries.push([row.name, row.rank]);
    }

    const insert = database.prepare(
        'INSERT INTO rank_snapshots (day, objective, ranks) VALUES (?, ?, ?)'
    );
    const cutoff = `-${HISTORY_DAYS} days`;
    database.transaction(() => {
        database.prepare('DELETE FROM rank_snapshots WHERE day = ?').run(day);
        for (const objective of objectives) {
            const payload = JSON.stringify(byObjective.get(objective) || []);
            insert.run(day, objective, zlib.gzipSync(Buffer.from(payload, 'utf8')));
        }
        const placeholders = objectives.map(() => '?').join(',');
        database
            .prepare(`DELETE FROM rank_snapshots WHERE objective NOT IN (${placeholders})`)
            .run(...objectives);
        database.prepare(`DELETE FROM rank_snapshots WHERE day < date('now', ?)`).run(cutoff);
    })();
    snapshotMapCache.clear();
}

function getPreviousSnapshotDay(database, referenceDay = todayUtc()) {
    const row = database
        .prepare('SELECT MAX(day) AS day FROM rank_snapshots WHERE day < ?')
        .get(referenceDay);
    return row && row.day ? row.day : null;
}

function getSnapshotMap(database, day, objective) {
    const key = `${day}\u0000${objective}`;
    if (snapshotMapCache.has(key)) return snapshotMapCache.get(key);
    const row = database
        .prepare('SELECT ranks FROM rank_snapshots WHERE day = ? AND objective = ?')
        .get(day, objective);
    let map = null;
    if (row && row.ranks) {
        try {
            const pairs = JSON.parse(zlib.gunzipSync(row.ranks).toString('utf8'));
            if (Array.isArray(pairs)) {
                map = new Map();
                for (const pair of pairs) {
                    if (
                        Array.isArray(pair) &&
                        typeof pair[0] === 'string' &&
                        pair[0] &&
                        Number.isFinite(Number(pair[1]))
                    ) {
                        map.set(pair[0].toLowerCase(), Number(pair[1]));
                    }
                }
            }
        } catch (error) {
            map = null;
        }
    }
    snapshotMapCache.set(key, map);
    return map;
}

function withRankHistory(previousRank, rank) {
    const current = Number(rank);
    const hasPrevious = previousRank !== undefined && previousRank !== null && Number.isFinite(previousRank);
    return {
        previousRank: hasPrevious ? previousRank : null,
        rankChange: hasPrevious && Number.isFinite(current) ? previousRank - current : null,
    };
}

// Adds previous-day rank information to a board's score rows. Positive
// rankChange means the player moved up (their rank number got smaller).
export function attachRankHistoryToScores(objective, scores) {
    const rows = Array.isArray(scores) ? scores : [];
    const database = getCacheDb();
    const historyDay = getPreviousSnapshotDay(database);
    if (!historyDay) {
        return {
            scores: rows.map((row) => (row && typeof row === 'object' ? { ...row, ...withRankHistory(null, row.rank) } : row)),
            historyDay: null,
        };
    }
    const snapshot = getSnapshotMap(database, historyDay, objective);
    return {
        scores: rows.map((row) => {
            if (!row || typeof row !== 'object') return row;
            const previous =
                snapshot && typeof row.name === 'string' ? snapshot.get(row.name.toLowerCase()) : undefined;
            return { ...row, ...withRankHistory(previous, row.rank) };
        }),
        historyDay,
    };
}

// Adds previous-day rank information to the player's cached board rows.
export function attachRankHistoryToPlayerBoards(boards, name) {
    const list = Array.isArray(boards) ? boards : [];
    const database = getCacheDb();
    const historyDay = getPreviousSnapshotDay(database);
    if (!historyDay) {
        return {
            boards: list.map((board) =>
                board && typeof board === 'object' ? { ...board, ...withRankHistory(null, board.rank) } : board
            ),
            historyDay: null,
        };
    }
    const needle = String(name || '').trim().toLowerCase();
    const snapshots = new Map();
    return {
        boards: list.map((board) => {
            if (!board || typeof board !== 'object') return board;
            if (!snapshots.has(board.objective)) {
                snapshots.set(board.objective, getSnapshotMap(database, historyDay, board.objective));
            }
            const snapshot = snapshots.get(board.objective);
            const previous = snapshot && needle ? snapshot.get(needle) : undefined;
            return { ...board, ...withRankHistory(previous, board.rank) };
        }),
        historyDay,
    };
}

async function doRefresh() {
    const database = getCacheDb();
    database
        .prepare(
            `UPDATE state
             SET running = 1, started_at = ?, last_error = NULL,
                 boards_ok = 0, boards_failed = 0
             WHERE id = 1`
        )
        .run(new Date().toISOString());

    let ok = 0;
    let failed = 0;
    let lastError = null;
    try {
        const boards = await fetchJson(`${API_URL}/leaderboards`);
        if (!Array.isArray(boards)) throw new Error('Unexpected leaderboard list');

        const listed = [];
        for (const board of boards) {
            if (!board || typeof board.objective !== 'string') continue;
            try {
                await refreshBoard(database, board);
                ok += 1;
                listed.push(board.objective);
            } catch (error) {
                failed += 1;
                lastError = `${board.objective}: ${error && error.message ? error.message : error}`;
                console.error(`[leaderboards] ${board.objective} refresh failed`, error);
            }
            database.prepare('UPDATE state SET boards_ok = ?, boards_failed = ? WHERE id = 1').run(ok, failed);
        }

        // Drop boards that are no longer published by the API.
        if (listed.length) {
            const placeholders = listed.map(() => '?').join(',');
            database.prepare(`DELETE FROM scores WHERE objective NOT IN (${placeholders})`).run(...listed);
            database.prepare(`DELETE FROM boards WHERE objective NOT IN (${placeholders})`).run(...listed);
        }

        const scoreCount = database.prepare('SELECT COUNT(*) AS c FROM scores').get().c;
        const playerCount = database
            .prepare('SELECT COUNT(DISTINCT name COLLATE NOCASE) AS c FROM scores')
            .get().c;
        try {
            saveDailySnapshot(database);
        } catch (snapshotError) {
            console.error('[leaderboards] could not save daily snapshot', snapshotError);
        }
        database
            .prepare(
                `UPDATE state
                 SET running = 0, last_completed_at = ?, last_error = ?,
                     score_count = ?, player_count = ?, boards_ok = ?, boards_failed = ?
                 WHERE id = 1`
            )
            .run(new Date().toISOString(), lastError, scoreCount, playerCount, ok, failed);
    } catch (error) {
        database
            .prepare('UPDATE state SET running = 0, last_error = ? WHERE id = 1')
            .run(String(error && error.message ? error.message : error));
        throw error;
    }
}

export function refreshLeaderboardCache() {
    if (refreshPromise) return refreshPromise;
    refreshPromise = doRefresh().finally(() => {
        refreshPromise = null;
    });
    return refreshPromise;
}

export function getLeaderboardCacheStatus() {
    const database = getCacheDb();
    const state = database.prepare('SELECT * FROM state WHERE id = 1').get();
    const boards = database.prepare('SELECT COUNT(*) AS c FROM boards').get().c;
    return {
        ready: Boolean(state.last_completed_at) && boards > 0,
        refreshing: Boolean(state.running) || Boolean(refreshPromise),
        lastCompletedAt: state.last_completed_at || null,
        boards,
        scores: Number(state.score_count) || 0,
        players: state.last_completed_at ? Number(state.player_count) || 0 : null,
        error: state.last_error || null,
    };
}

// Kick off a refresh when the snapshot is missing or older than the configured
// age. Returns the current status immediately; the refresh continues in the
// background so first-time visitors see a "preparing" state instead of a hung
// request.
export function ensureLeaderboardCache({ force = false } = {}) {
    const status = getLeaderboardCacheStatus();
    const hours = Number(process.env.STS_LEADERBOARD_CACHE_HOURS) || DEFAULT_REFRESH_HOURS;
    const last = status.lastCompletedAt ? Date.parse(status.lastCompletedAt) : NaN;
    const stale = !Number.isFinite(last) || Date.now() - last >= hours * 3600 * 1000;
    if (force || (stale && !status.refreshing)) {
        refreshLeaderboardCache().catch((error) => {
            console.error('[leaderboards] cache refresh failed', error);
        });
    }
    return getLeaderboardCacheStatus();
}

const UUID_CACHE_TTL_MS = 60 * 60 * 1000;
const UUID_CACHE_LIMIT = 1000;
const uuidNameCache = new Map();

// Accepts dashed (8-4-4-4-12) or bare 32-hex Minecraft UUIDs and returns the
// lowercase dashed form used by Monumenta's API, or null when it is not a UUID.
export function normalizeMinecraftUuid(value) {
    const clean = String(value || '')
        .trim()
        .replace(/-/g, '')
        .toLowerCase();
    if (!/^[0-9a-f]{32}$/.test(clean)) return null;
    return `${clean.slice(0, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}-${clean.slice(16, 20)}-${clean.slice(20)}`;
}

export function isMinecraftUuid(value) {
    return normalizeMinecraftUuid(value) !== null;
}

function readStoredMinecraftUuidName(database, dashed) {
    if (!database) return null;
    try {
        return (
            database
                .prepare('SELECT uuid, name, source, resolved_at FROM minecraft_uuid_names WHERE uuid = ?')
                .get(dashed) || null
        );
    } catch (e) {
        return null;
    }
}

function storeMinecraftUuidName(database, dashed, name, source) {
    if (!database) return;
    try {
        database
            .prepare(
                `INSERT INTO minecraft_uuid_names (uuid, name, source, resolved_at)
                 VALUES (?, ?, ?, datetime('now'))
                 ON CONFLICT(uuid) DO UPDATE SET
                     name = excluded.name,
                     source = excluded.source,
                     resolved_at = datetime('now')`
            )
            .run(dashed, name, source || null);
    } catch (e) {
        // Persisting is best-effort; resolution still works from memory.
    }
}

function rememberUuidName(dashed, name) {
    uuidNameCache.delete(dashed);
    uuidNameCache.set(dashed, { name, at: Date.now() });
    if (uuidNameCache.size > UUID_CACHE_LIMIT) {
        uuidNameCache.delete(uuidNameCache.keys().next().value);
    }
}

// The stored mapping for a Minecraft UUID, for reuse outside leaderboard
// search. Returns { uuid, name, source, resolvedAt } or null.
export function getStoredMinecraftUuidName(value) {
    const dashed = normalizeMinecraftUuid(value);
    if (!dashed) return null;
    try {
        const row = readStoredMinecraftUuidName(getCacheDb(), dashed);
        if (!row) return null;
        return {
            uuid: row.uuid,
            name: row.name,
            source: row.source || null,
            resolvedAt: row.resolved_at,
        };
    } catch (e) {
        return null;
    }
}

// Resolve a Minecraft UUID to the player's current name. The advancements
// leaderboard accepts a dashed UUID and returns each matching entry's name;
// Mojang's session server is the fallback when that lookup is unavailable.
export async function resolveMinecraftUuidToName(value) {
    const dashed = normalizeMinecraftUuid(value);
    if (!dashed) return null;
    const cached = uuidNameCache.get(dashed);
    if (cached && Date.now() - cached.at < UUID_CACHE_TTL_MS) return cached.name;

    let database = null;
    let stored = null;
    try {
        database = getCacheDb();
        stored = readStoredMinecraftUuidName(database, dashed);
    } catch (e) {
        // Cache DB unavailable; fall back to live lookups below.
    }
    let storedName = stored && stored.name ? stored.name : null;
    if (storedName) {
        const storedAt = new Date(String(stored.resolved_at || '').replace(' ', 'T') + 'Z').getTime();
        if (Number.isFinite(storedAt) && Date.now() - storedAt < UUID_CACHE_TTL_MS) {
            rememberUuidName(dashed, storedName);
            return storedName;
        }
    }

    let name = null;
    let source = null;
    try {
        const data = await fetchJson(
            `${API_URL}/advleaderboard?search=${encodeURIComponent(dashed)}&limit=25`
        );
        const rows = Array.isArray(data) ? data : Array.isArray(data && data.data) ? data.data : [];
        const match = rows.find(
            (row) =>
                row &&
                normalizeMinecraftUuid(row.uuid) === dashed &&
                typeof row.name === 'string' &&
                row.name.trim()
        );
        if (match) {
            name = match.name.trim();
            source = 'monumenta';
        }
    } catch (e) {
        // Fall back to Mojang below.
    }
    if (!name) {
        try {
            const response = await fetch(
                `https://sessionserver.mojang.com/session/minecraft/profile/${dashed.replace(/-/g, '')}`,
                {
                    signal: AbortSignal.timeout(10000),
                    headers: { 'User-Agent': 'sts.deepa.cat' },
                }
            );
            if (response.ok) {
                const data = await response.json();
                if (data && typeof data.name === 'string' && data.name.trim()) {
                    name = data.name.trim();
                    source = 'mojang';
                }
            }
        } catch (e) {
            // Unknown UUID / offline.
        }
    }
    if (name) {
        storeMinecraftUuidName(database, dashed, name, source);
        rememberUuidName(dashed, name);
        return name;
    }
    // Keep serving the last known mapping when upstream lookups are unavailable,
    // without refreshing its timestamp so a later request retries upstream.
    if (storedName) return storedName;
    return null;
}

export function findPlayerLeaderboards(name) {
    const database = getCacheDb();
    const trimmed = String(name || '').trim();
    if (!trimmed) return [];
    return database
        .prepare(
            `SELECT b.objective, b.display_name AS displayName, b.category,
                    b.total, s.rank, s.score
             FROM scores s
             JOIN boards b ON b.objective = s.objective
             WHERE s.name = ? COLLATE NOCASE
             ORDER BY COALESCE(b.category, '~'), b.display_name COLLATE NOCASE`
        )
        .all(trimmed);
}

// Board-scoped search against the cached snapshot. Returns null when the board
// has not been indexed yet so the caller can fall back to the live API.
export function searchLeaderboardScores(objective, name, limit = 100, { exact = false } = {}) {
    const database = getCacheDb();
    const board = database
        .prepare('SELECT objective, display_name AS displayName, total FROM boards WHERE objective = ?')
        .get(objective);
    if (!board) return null;

    const needle = String(name || '').trim();
    if (!needle) return { board, matches: [], truncated: false };

    let matches;
    if (exact) {
        matches = database
            .prepare(
                `SELECT name, score, rank
                 FROM scores
                 WHERE objective = ? AND name = ? COLLATE NOCASE
                 ORDER BY rank
                 LIMIT ?`
            )
            .all(objective, needle, limit + 1);
    } else {
        const escaped = needle.replace(/[\\%_]/g, '\\$&');
        matches = database
            .prepare(
                `SELECT name, score, rank
                 FROM scores
                 WHERE objective = ? AND name LIKE ? ESCAPE '\\'
                 ORDER BY rank
                 LIMIT ?`
            )
            .all(objective, `%${escaped}%`, limit + 1);
    }

    return {
        board,
        matches: matches.slice(0, limit),
        truncated: matches.length > limit,
    };
}
