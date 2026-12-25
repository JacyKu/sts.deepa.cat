import crypto from 'node:crypto';
import { getDb } from './sts-builds.js';

// Saved Runestone decks live in the same SQLite database as builds (and are
// snapshotted by the existing database backups). The lifecycle mirrors builds:
// signed-out saves create anonymous link snapshots owned by a browser cookie,
// signed-in saves belong to the account, revisions are recorded for old
// ?v=<revision> links, and soft-deleted decks stay restorable for 30 days.

const db = getDb();

export const DECK_NAME_MAX = 60;
export const DECK_MIN = 27;
export const DECK_MAX = 45;
export const DECK_RESTORE_DAYS = 30;

db.exec(`
  CREATE TABLE IF NOT EXISTS decks (
    id TEXT PRIMARY KEY,
    state TEXT NOT NULL,
    user_id TEXT,
    name TEXT,
    creator_token TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    revision INTEGER NOT NULL DEFAULT 1,
    is_public INTEGER NOT NULL DEFAULT 0,
    anonymous INTEGER NOT NULL DEFAULT 0,
    author_name TEXT,
    author_avatar TEXT,
    publicized_at TEXT,
    deleted_at TEXT,
    deleted_by TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_decks_user ON decks (user_id);
  CREATE INDEX IF NOT EXISTS idx_decks_public ON decks (is_public, updated_at);
  CREATE INDEX IF NOT EXISTS idx_decks_user_created ON decks (user_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_decks_deleted ON decks (user_id, deleted_at);

  CREATE TABLE IF NOT EXISTS deck_revisions (
    deck_id TEXT NOT NULL,
    revision INTEGER NOT NULL,
    state TEXT NOT NULL,
    name TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (deck_id, revision)
  );
  CREATE TRIGGER IF NOT EXISTS decks_revision_insert
  AFTER INSERT ON decks
  BEGIN
    INSERT OR REPLACE INTO deck_revisions (deck_id, revision, state, name, created_at)
    VALUES (NEW.id, NEW.revision, NEW.state, NEW.name,
            COALESCE(NEW.updated_at, datetime('now')));
  END;
  CREATE TRIGGER IF NOT EXISTS decks_revision_update
  AFTER UPDATE OF revision ON decks
  WHEN NEW.revision <> OLD.revision
  BEGIN
    INSERT OR REPLACE INTO deck_revisions (deck_id, revision, state, name, created_at)
    VALUES (NEW.id, NEW.revision, NEW.state, NEW.name,
            COALESCE(NEW.updated_at, datetime('now')));
  END;
  CREATE TRIGGER IF NOT EXISTS decks_revision_delete
  AFTER DELETE ON decks
  BEGIN
    DELETE FROM deck_revisions WHERE deck_id = OLD.id;
  END;
`);

// Trigger creation on a fresh table already records inserts. Backfill just in
// case rows somehow existed before the revision table was added.
db.prepare(
    `INSERT OR IGNORE INTO deck_revisions (deck_id, revision, state, name, created_at)
     SELECT id, revision, state, name, COALESCE(updated_at, created_at) FROM decks`
).run();
db.prepare('UPDATE decks SET updated_at = created_at WHERE updated_at IS NULL').run();
const deckColumns = db.prepare('PRAGMA table_info(decks)').all();
if (!deckColumns.some((column) => column.name === 'revision_history_public')) {
    db.exec('ALTER TABLE decks ADD COLUMN revision_history_public INTEGER NOT NULL DEFAULT 0');
}

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const ID_LENGTH = 8;

function randomId() {
    const bytes = crypto.randomBytes(ID_LENGTH);
    let id = '';
    for (let i = 0; i < ID_LENGTH; i += 1) {
        id += ALPHABET[bytes[i] % ALPHABET.length];
    }
    return id;
}

function cleanDeckName(name) {
    if (typeof name !== 'string') return null;
    const text = name.trim().slice(0, DECK_NAME_MAX);
    return text || null;
}

const escapeLike = (value) => '%' + String(value).replace(/[\\%_]/g, (m) => '\\' + m) + '%';

// Canonical deck state is the content only: the name is a column so renaming
// doesn't change the content identity used for de-duplicating saves.
export function canonicalDeckState(state) {
    if (!state || typeof state !== 'object' || Array.isArray(state)) return null;
    const rawDeck = state.deck || state.d;
    if (!rawDeck || typeof rawDeck !== 'object' || Array.isArray(rawDeck)) return null;
    const entries = Object.entries(rawDeck);
    if (entries.length > 250) return null;
    const normalized = {};
    let total = 0;
    for (const [rawKey, rawValue] of entries) {
        const key = String(rawKey);
        if (!/^\d{1,7}$/.test(key)) return null;
        const id = Number(key);
        if (!Number.isInteger(id) || id <= 0) return null;
        const copies = Number(rawValue);
        if (!Number.isInteger(copies) || copies < 1 || copies > 3) return null;
        total += copies;
        if (total > DECK_MAX) return null;
        normalized[String(id)] = copies;
    }
    const sorted = {};
    for (const key of Object.keys(normalized).sort((a, b) => Number(a) - Number(b))) {
        sorted[key] = normalized[key];
    }
    const rawCardArt = state.cardArt || state.a;
    const cardArt = {};
    if (rawCardArt && typeof rawCardArt === 'object' && !Array.isArray(rawCardArt)) {
        for (const [rawKey, rawValue] of Object.entries(rawCardArt)) {
            const key = String(rawKey);
            if (!normalized[key]) continue;
            const value = String(rawValue || '');
            if (!/^[A-Za-z0-9_-]{1,64}$/.test(value)) return null;
            cardArt[key] = value;
        }
    }
    const sortedArt = {};
    for (const key of Object.keys(cardArt).sort((a, b) => Number(a) - Number(b))) {
        sortedArt[key] = cardArt[key];
    }
    const result = {
        deck: sorted,
        standardRules: state.standardRules !== false && state.s !== 0 && state.s !== false,
    };
    if (Object.keys(sortedArt).length > 0) result.cardArt = sortedArt;
    return JSON.stringify(result);
}

function parseState(raw) {
    try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && parsed.deck && typeof parsed.deck === 'object') {
            const cardArt = {};
            if (parsed.cardArt && typeof parsed.cardArt === 'object' && !Array.isArray(parsed.cardArt)) {
                for (const [rawKey, rawValue] of Object.entries(parsed.cardArt)) {
                    const key = String(rawKey);
                    if (!parsed.deck[key]) continue;
                    const value = String(rawValue || '');
                    if (/^[A-Za-z0-9_-]{1,64}$/.test(value)) cardArt[key] = value;
                }
            }
            return {
                deck: parsed.deck,
                standardRules: parsed.standardRules !== false,
                cardArt,
            };
        }
    } catch {
        // Fall through to an empty state for a corrupted row.
    }
    return { deck: {}, standardRules: true, cardArt: {} };
}

function parseDeckRow(row) {
    if (!row) return null;
    return { ...row, parsedState: parseState(row.state) };
}

// Save a snapshot. Re-saving an identical deck keeps the same row/link (unless
// forceNew / copy is requested), matching builds. Anonymous rows are only
// editable in place by the browser holding the row's creator token cookie.
export function findDeckByState(userId, state) {
    if (!userId) return null;
    const canonical = typeof state === 'string' ? state : canonicalDeckState(state);
    if (!canonical) return null;
    const row = db
        .prepare('SELECT id FROM decks WHERE state = ? AND user_id = ? AND deleted_at IS NULL LIMIT 1')
        .get(canonical, userId);
    return row ? row.id : null;
}

export function saveDeck({ state, userId, name, getCreatorToken = null, forceNew = false }) {
    const canonical = canonicalDeckState(state);
    if (!canonical) return null;
    const existing = forceNew
        ? null
        : userId
          ? db
                .prepare(
                    'SELECT id, name, creator_token FROM decks WHERE state = ? AND user_id = ? AND deleted_at IS NULL LIMIT 1'
                )
                .get(canonical, userId)
          : db
                .prepare(
                    'SELECT id, name, creator_token FROM decks WHERE state = ? AND user_id IS NULL AND deleted_at IS NULL LIMIT 1'
                )
                .get(canonical);
    if (existing) {
        const ownsExisting = userId
            ? true
            : typeof getCreatorToken === 'function' &&
              existing.creator_token &&
              getCreatorToken(existing.id) === existing.creator_token;
        if (ownsExisting) {
            const nextName = name !== undefined ? cleanDeckName(name) : existing.name;
            if (nextName !== existing.name) {
                db.prepare(
                    "UPDATE decks SET name = ?, updated_at = datetime('now'), revision = revision + 1 WHERE id = ?"
                ).run(nextName, existing.id);
            }
            return { id: existing.id, isNew: false };
        }
    }

    let id = randomId();
    for (let i = 0; i < 10; i += 1) {
        if (!db.prepare('SELECT 1 FROM decks WHERE id = ? COLLATE NOCASE').get(id)) break;
        id = randomId();
    }
    const creatorToken = userId ? null : crypto.randomBytes(16).toString('hex');
    db.prepare(
        `INSERT INTO decks (id, state, user_id, name, creator_token, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
    ).run(id, canonical, userId || null, cleanDeckName(name), creatorToken);
    return { id, isNew: true, creatorToken };
}

const DECK_ROW_SELECT =
    'SELECT id, state, user_id, name, creator_token, created_at, updated_at, revision, is_public, anonymous, author_name, author_avatar, publicized_at, revision_history_public, deleted_at, deleted_by FROM decks WHERE id = ?';

export function getDeck(id, { includeDeleted = false } = {}) {
    if (!id || typeof id !== 'string' || !/^[A-Za-z0-9]+$/.test(id)) return null;
    const filter = includeDeleted ? '' : ' AND deleted_at IS NULL';
    const row =
        db.prepare(DECK_ROW_SELECT + filter).get(id) ||
        db.prepare(`${DECK_ROW_SELECT} COLLATE NOCASE${filter}`).get(id);
    return parseDeckRow(row);
}

export function getDeckRevision(id, revision) {
    if (!id || typeof id !== 'string' || !/^[A-Za-z0-9]+$/.test(id)) return null;
    const revisionNumber = Number(revision);
    if (!Number.isInteger(revisionNumber) || revisionNumber < 1) return null;
    const row = db
        .prepare(
            `SELECT deck_id, revision, state, name, created_at
             FROM deck_revisions WHERE deck_id = ? AND revision = ?`
        )
        .get(id, revisionNumber);
    if (!row) return null;
    return { ...row, parsedState: parseState(row.state) };
}

// Newest-first metadata for the deck builder's revision history UI.
export function listDeckRevisions(id, { limit = 200 } = {}) {
    if (!id || typeof id !== 'string' || !/^[A-Za-z0-9]+$/.test(id)) return [];
    const cap = Math.min(Math.max(Number(limit) || 200, 1), 500);
    return db
        .prepare(
            `SELECT revision, name, created_at
             FROM deck_revisions
             WHERE deck_id = ?
             ORDER BY revision DESC
             LIMIT ?`
        )
        .all(id, cap);
}

export function setDeckRevisionHistoryPublic(id, { userId = null, creatorToken = null, enabled = false } = {}) {
    if (!id || typeof id !== 'string' || !/^[A-Za-z0-9]+$/.test(id)) return null;
    const row = db.prepare('SELECT user_id, creator_token FROM decks WHERE id = ? AND deleted_at IS NULL').get(id);
    if (!row) return null;
    const allowed =
        Boolean(userId && row.user_id && row.user_id === userId) ||
        Boolean(!row.user_id && creatorToken && creatorToken === row.creator_token);
    if (!allowed) return null;
    db.prepare('UPDATE decks SET revision_history_public = ? WHERE id = ? AND deleted_at IS NULL').run(
        enabled ? 1 : 0,
        id
    );
    return { publicHistory: Boolean(enabled) };
}

// Copy an older snapshot back into the live row as a brand-new revision.
export function restoreDeckRevision(id, { userId = null, creatorToken = null, revision, name } = {}) {
    if (!id || typeof id !== 'string' || !/^[A-Za-z0-9]+$/.test(id)) return null;
    const revisionNumber = Number(revision);
    if (!Number.isInteger(revisionNumber) || revisionNumber < 1) return null;
    const current = db
        .prepare('SELECT id, user_id, creator_token FROM decks WHERE id = ? AND deleted_at IS NULL')
        .get(id);
    if (!current) return null;
    const allowed =
        Boolean(userId && current.user_id && current.user_id === userId) ||
        Boolean(!current.user_id && creatorToken && creatorToken === current.creator_token);
    if (!allowed) return null;
    const snapshot = getDeckRevision(current.id, revisionNumber);
    if (!snapshot) return null;
    const canonical = canonicalDeckState(snapshot.parsedState) || snapshot.state;
    if (!canonical) return null;
    const restoredName = name !== undefined ? cleanDeckName(name) : snapshot.name || null;
    const sets = ['state = ?', 'name = ?', "updated_at = datetime('now')", 'revision = revision + 1'];
    const params = [canonical, restoredName];
    if (userId && !current.user_id) {
        sets.push('user_id = ?', 'creator_token = NULL');
        params.push(userId);
    }
    params.push(current.id);
    const result = db
        .prepare(
            `UPDATE decks SET ${sets.join(', ')}
             WHERE id = ? AND deleted_at IS NULL`
        )
        .run(...params);
    if (!result.changes) return null;
    const saved = db.prepare('SELECT revision, name FROM decks WHERE id = ?').get(current.id);
    return saved
        ? { revision: Number(saved.revision), name: saved.name || null, url: `/d/${current.id}` }
        : null;
}

export function listDecksByUser(userId) {
    if (!userId) return [];
    return db
        .prepare(
            `SELECT id, state, user_id, name, created_at, updated_at, revision, is_public, anonymous, author_name, author_avatar
             FROM decks WHERE user_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC`
        )
        .all(userId)
        .map(parseDeckRow);
}

// Public Deck Database listing: every account's published decks, newest or
// recently updated first, with name/author search and pagination. Deleted
// accounts' decks are hidden even if the row kept is_public set.
export function listPublicDecks({ q = null, author = null, sort = 'updated', page = 1, limit = 24 } = {}) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(60, Math.max(1, Number(limit) || 24));
    const offset = (safePage - 1) * safeLimit;
    const where = [
        'd.is_public = 1',
        'd.deleted_at IS NULL',
        'NOT EXISTS (SELECT 1 FROM users u WHERE u.discord_id = d.user_id AND u.deleted_at IS NOT NULL)',
    ];
    const params = [];
    if (q && typeof q === 'string') {
        const clean = q.trim().slice(0, 100);
        if (clean) {
            where.push("d.name LIKE ? ESCAPE '\\'");
            params.push(escapeLike(clean));
        }
    }
    if (author && typeof author === 'string') {
        const clean = author.trim().slice(0, 60);
        if (clean) {
            where.push("d.author_name LIKE ? ESCAPE '\\'");
            params.push(escapeLike(clean));
        }
    }
    const order =
        sort === 'name'
            ? "LOWER(COALESCE(d.name, '')) ASC, d.id ASC"
            : sort === 'new'
              ? 'd.created_at DESC, d.id DESC'
              : 'd.updated_at DESC, d.id DESC';
    const rows = db
        .prepare(
            `SELECT d.id, d.state, d.user_id, d.name, d.created_at, d.updated_at, d.revision,
                    d.is_public, d.anonymous, d.author_name, d.author_avatar, d.publicized_at
             FROM decks d
             WHERE ${where.join(' AND ')}
             ORDER BY ${order}
             LIMIT ? OFFSET ?`
        )
        .all(...params, safeLimit + 1, offset);
    return {
        decks: rows.slice(0, safeLimit).map(parseDeckRow),
        hasMore: rows.length > safeLimit,
    };
}

// Public decks owned by one account, newest first (for public profiles).
export function listPublicDecksByUser(userId, { limit = 50 } = {}) {
    if (!userId) return [];
    const pageSize = Math.min(100, Math.max(1, Number(limit) || 50));
    return db
        .prepare(
            `SELECT id, name, created_at, updated_at, revision, state, anonymous, author_name
            FROM decks
            WHERE user_id = ? AND is_public = 1 AND deleted_at IS NULL
             ORDER BY updated_at DESC
             LIMIT ?`
        )
        .all(userId, pageSize)
        .map(parseDeckRow);
}

export function deckNameTakenByUser(userId, name, excludeId) {
    const clean = cleanDeckName(name);
    if (!userId || !clean) return false;
    const row = excludeId
        ? db
              .prepare(
                  `SELECT 1 FROM decks
                   WHERE user_id = ? AND name = ? COLLATE NOCASE AND id != ? AND deleted_at IS NULL LIMIT 1`
              )
              .get(userId, clean, excludeId)
        : db
              .prepare(
                  `SELECT 1 FROM decks
                   WHERE user_id = ? AND name = ? COLLATE NOCASE AND deleted_at IS NULL LIMIT 1`
              )
              .get(userId, clean);
    return Boolean(row);
}

export function uniqueDeckName(userId, name, excludeId = null) {
    const base = cleanDeckName(name);
    if (!base) return null;
    if (!userId || !deckNameTakenByUser(userId, base, excludeId)) return base;
    for (let attempt = 2; attempt < 10000; attempt += 1) {
        const suffix = ` (${attempt})`;
        const candidate = base.slice(0, DECK_NAME_MAX - suffix.length).trimEnd() + suffix;
        if (!deckNameTakenByUser(userId, candidate, excludeId)) return candidate;
    }
    return base.slice(0, DECK_NAME_MAX);
}

export function updateDeckState(id, userId, creatorToken, { state, name } = {}) {
    if (!id) return false;
    const canonical = canonicalDeckState(state);
    if (!canonical) return false;
    const sets = ['state = ?'];
    const params = [canonical];
    if (name !== undefined) {
        if (name !== null && typeof name !== 'string') return false;
        sets.push('name = ?');
        params.push(cleanDeckName(name));
    }
    const current = db
        .prepare(
            `SELECT state, name FROM decks
             WHERE id = ? AND (user_id = ? OR (user_id IS NULL AND creator_token = ?)) AND deleted_at IS NULL`
        )
        .get(id, userId || null, creatorToken || null);
    if (!current) return false;
    const nextName = name !== undefined ? cleanDeckName(name) : current.name;
    const unchanged = current.state === canonical && current.name === nextName;
    if (!unchanged) {
        params.push(id, userId || null, creatorToken || null);
        db.prepare(
            `UPDATE decks SET ${sets.join(', ')}, updated_at = datetime('now'), revision = revision + 1
             WHERE id = ? AND (user_id = ? OR (user_id IS NULL AND creator_token = ?)) AND deleted_at IS NULL`
        ).run(...params);
    }
    if (userId) {
        db.prepare(
            'UPDATE decks SET user_id = ?, creator_token = NULL WHERE id = ? AND user_id IS NULL AND deleted_at IS NULL'
        ).run(userId, id);
    }
    return true;
}

export function updateDeckName(id, userId, name) {
    if (!id || !userId) return false;
    const clean = cleanDeckName(name);
    const current = db
        .prepare('SELECT name FROM decks WHERE id = ? AND user_id = ? AND deleted_at IS NULL')
        .get(id, userId);
    if (!current) return false;
    if (current.name === clean) return true;
    return (
        db
            .prepare(
                "UPDATE decks SET name = ?, updated_at = datetime('now'), revision = revision + 1 WHERE id = ? AND user_id = ? AND deleted_at IS NULL"
            )
            .run(clean, id, userId).changes > 0
    );
}

export function setDeckPublic(id, userId, creatorToken, { isPublic, anonymous, authorName, authorAvatar } = {}) {
    if (!id) return false;
    const current = db
        .prepare(
            `SELECT is_public, anonymous, author_name, author_avatar FROM decks
             WHERE id = ? AND (user_id = ? OR (user_id IS NULL AND creator_token = ?)) AND deleted_at IS NULL`
        )
        .get(id, userId || null, creatorToken || null);
    if (!current) return false;
    const nextAuthorName = isPublic
        ? typeof authorName === 'string' && authorName
            ? authorName.slice(0, 60)
            : null
        : current.author_name;
    const nextAuthorAvatar = isPublic
        ? typeof authorAvatar === 'string'
            ? authorAvatar
            : null
        : current.author_avatar;
    const changed =
        (current.is_public === 1) !== Boolean(isPublic) ||
        (current.anonymous === 1) !== Boolean(anonymous) ||
        current.author_name !== nextAuthorName ||
        current.author_avatar !== nextAuthorAvatar;
    if (changed) {
        const sets = [
            'is_public = ?',
            'anonymous = ?',
            'author_name = ?',
            'author_avatar = ?',
            "updated_at = datetime('now')",
        ];
        const params = [isPublic ? 1 : 0, anonymous ? 1 : 0, nextAuthorName, nextAuthorAvatar];
        if (isPublic) {
            sets.push("publicized_at = datetime('now')");
        }
        params.push(id, userId || null, creatorToken || null);
        db.prepare(
            `UPDATE decks SET ${sets.join(', ')}, revision = revision + 1
             WHERE id = ? AND (user_id = ? OR (user_id IS NULL AND creator_token = ?)) AND deleted_at IS NULL`
        ).run(...params);
    }
    if (userId) {
        db.prepare(
            'UPDATE decks SET user_id = ?, creator_token = NULL WHERE id = ? AND user_id IS NULL AND deleted_at IS NULL'
        ).run(userId, id);
    }
    return true;
}

export function deleteDeck(id, userId) {
    if (!id || !userId) return false;
    const result = db
        .prepare(
            `UPDATE decks
             SET deleted_at = datetime('now'), deleted_by = ?, is_public = 0, revision_history_public = 0,
                 user_id = NULL, anonymous = 1, author_name = NULL, author_avatar = NULL,
                 updated_at = datetime('now')
             WHERE id = ? AND user_id = ? AND deleted_at IS NULL`
        )
        .run(userId, id, userId);
    return result.changes > 0;
}

export function listDeletedDecks(userId, { days = DECK_RESTORE_DAYS, limit = 200 } = {}) {
    if (!userId) return [];
    const pageSize = Math.min(Math.max(Number(limit) || 200, 1), 500);
    return db
        .prepare(
            `SELECT id, name, created_at, updated_at, deleted_at,
                    datetime(deleted_at, '+${Math.max(1, Number(days) || DECK_RESTORE_DAYS)} days') AS restore_until
             FROM decks
             WHERE deleted_by = ? AND deleted_at IS NOT NULL
               AND deleted_at >= datetime('now', ?)
             ORDER BY deleted_at DESC
             LIMIT ?`
        )
        .all(userId, `-${Math.max(1, Number(days) || DECK_RESTORE_DAYS)} days`, pageSize);
}

export function restoreDeck(id, userId) {
    if (!id || !userId) return null;
    const row = db
        .prepare(
            `SELECT id, name FROM decks
             WHERE id = ? AND deleted_by = ? AND deleted_at IS NOT NULL
               AND deleted_at >= datetime('now', ?)`
        )
        .get(id, userId, `-${DECK_RESTORE_DAYS} days`);
    if (!row) return null;
    let name = row.name;
    if (name && deckNameTakenByUser(userId, name, id)) {
        name = uniqueDeckName(userId, name, id);
    }
    const result = db
        .prepare(
            `UPDATE decks
             SET deleted_at = NULL, deleted_by = NULL, user_id = ?, anonymous = 0, name = ?,
                 updated_at = datetime('now')
             WHERE id = ? AND deleted_by = ? AND deleted_at IS NOT NULL`
        )
        .run(userId, name ?? null, id, userId);
    return result.changes > 0 ? { id, name } : null;
}

export function purgeExpiredDeletedDecks({ days = DECK_RESTORE_DAYS } = {}) {
    const span = `-${Math.max(1, Number(days) || DECK_RESTORE_DAYS)} days`;
    return db.prepare(`DELETE FROM decks WHERE deleted_at IS NOT NULL AND deleted_at < datetime('now', ?)`).run(span)
        .changes;
}

export function countRecentDecks(userId, minutes = 24 * 60) {
    if (!userId) return 0;
    const span = `-${Math.max(1, Math.floor(Number(minutes) || 24 * 60))} minutes`;
    return db
        .prepare(
            "SELECT COUNT(*) AS c FROM decks WHERE user_id = ? AND deleted_at IS NULL AND created_at >= datetime('now', ?)"
        )
        .get(userId, span).c;
}

export function deleteDeckUserData(userId) {
    if (!userId) return false;
    db.prepare(
        'UPDATE decks SET is_public = 0, user_id = NULL, anonymous = 1, author_name = NULL, author_avatar = NULL WHERE user_id = ?'
    ).run(userId);
    return true;
}
