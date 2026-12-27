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
import Database from 'better-sqlite3';

const CACHE_DB = process.env.STS_LEADERBOARD_CACHE_DB || path.join(process.cwd(), 'data', 'leaderboard-cache.db');
const API_URL = 'https://api.playmonumenta.com';
const PAGE_SIZE = 100; // the API caps this at 100
const PAGE_CONCURRENCY = 6;
const REQUEST_TIMEOUT_MS = 20000;
const DEFAULT_REFRESH_HOURS = 24;

let cacheDb = null;
let refreshPromise = null;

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
export function searchLeaderboardScores(objective, name, limit = 100) {
    const database = getCacheDb();
    const board = database
        .prepare('SELECT objective, display_name AS displayName, total FROM boards WHERE objective = ?')
        .get(objective);
    if (!board) return null;

    const needle = String(name || '').trim();
    if (!needle) return { board, matches: [], truncated: false };

    const escaped = needle.replace(/[\\%_]/g, '\\$&');
    const matches = database
        .prepare(
            `SELECT name, score, rank
             FROM scores
             WHERE objective = ? AND name LIKE ? ESCAPE '\\'
             ORDER BY rank
             LIMIT ?`
        )
        .all(objective, `%${escaped}%`, limit + 1);

    return {
        board,
        matches: matches.slice(0, limit),
        truncated: matches.length > limit,
    };
}
