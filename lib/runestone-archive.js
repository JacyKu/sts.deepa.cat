import { getDb } from './sts-builds.js';
import { saveDeck } from './sts-decks.js';

const db = getDb();

db.exec(`
CREATE TABLE IF NOT EXISTS runestone_archive_decks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    deck_id TEXT,
    name TEXT NOT NULL,
    boss_id INTEGER NOT NULL,
    boss_name TEXT NOT NULL,
    import_string TEXT NOT NULL,
    cards TEXT NOT NULL DEFAULT '{}',
    notes TEXT NOT NULL DEFAULT '',
    author_id TEXT,
    author_name TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_runestone_archive_name ON runestone_archive_decks(name);
CREATE INDEX IF NOT EXISTS idx_runestone_archive_boss ON runestone_archive_decks(boss_name);
`);

const archiveColumns = db.prepare('PRAGMA table_info(runestone_archive_decks)').all();
if (!archiveColumns.some((column) => column.name === 'deck_id')) {
    db.exec('ALTER TABLE runestone_archive_decks ADD COLUMN deck_id TEXT');
}
db.exec('CREATE INDEX IF NOT EXISTS idx_runestone_archive_deck ON runestone_archive_decks(deck_id)');

function parseRow(row) {
    if (!row) return null;
    let cards = {};
    try {
        cards = JSON.parse(row.cards || '{}');
    } catch {
        cards = {};
    }
    const deckId = row.deck_id || null;
    const deckRevision = row.deck_revision != null ? Number(row.deck_revision) : deckId ? 1 : null;
    return {
        id: row.id,
        name: row.name,
        bossId: row.boss_id,
        bossName: row.boss_name,
        importString: row.import_string,
        cards,
        notes: row.notes || '',
        authorName: row.author_name || '',
        createdAt: row.created_at,
        deckId,
        deckRevision,
        deckUrl: deckId ? `/d/${encodeURIComponent(deckId)}` : null,
    };
}

const SELECT_ARCHIVE = `
    SELECT a.*, d.revision AS deck_revision, d.deleted_at AS deck_deleted_at
    FROM runestone_archive_decks a
    LEFT JOIN decks d ON d.id = a.deck_id
`;

// Give archive entries created before deck linking a normal deck row so old
// saved links keep working through /runestones/builder/<id>.
const unlinkedRows = db.prepare('SELECT id, name, cards FROM runestone_archive_decks WHERE deck_id IS NULL').all();
if (unlinkedRows.length > 0) {
    const updateDeckId = db.prepare('UPDATE runestone_archive_decks SET deck_id = ? WHERE id = ?');
    for (const row of unlinkedRows) {
        try {
            const cards = JSON.parse(row.cards || '{}');
            const linkedDeck = saveDeck({
                state: { deck: cards, standardRules: false },
                userId: null,
                name: String(row.name || '').trim() || 'Runestone Deck',
                getCreatorToken: () => null,
                forceNew: true,
            });
            if (linkedDeck?.id) updateDeckId.run(linkedDeck.id, row.id);
        } catch {
            // Leave malformed legacy rows unlinked.
        }
    }
}

export function saveArchivedDeck({
    name,
    bossId,
    bossName,
    importString,
    cards,
    notes = '',
    authorId = null,
    authorName = '',
}) {
    const cleanName = String(name || '')
        .trim()
        .slice(0, 100);
    const linkedDeck = saveDeck({
        state: { deck: cards || {}, standardRules: false },
        userId: null,
        name: cleanName,
        getCreatorToken: () => null,
        forceNew: true,
    });
    const result = db
        .prepare(
            `INSERT INTO runestone_archive_decks
                (deck_id, name, boss_id, boss_name, import_string, cards, notes, author_id, author_name)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
            linkedDeck?.id || null,
            cleanName,
            Number(bossId),
            String(bossName || '')
                .trim()
                .slice(0, 100),
            String(importString || '')
                .trim()
                .slice(0, 6000),
            JSON.stringify(cards || {}),
            String(notes || '')
                .trim()
                .slice(0, 1000),
            authorId ? String(authorId) : null,
            String(authorName || '')
                .trim()
                .slice(0, 100)
        );
    return getArchivedDeck(result.lastInsertRowid);
}

export function searchArchivedDecks(query = '', limit = 25) {
    const safeLimit = Math.min(Math.max(Number(limit) || 25, 1), 100);
    const text = String(query || '').trim();
    if (!text) {
        return db
            .prepare(`${SELECT_ARCHIVE} ORDER BY datetime(a.created_at) DESC, a.id DESC LIMIT ?`)
            .all(safeLimit)
            .map(parseRow);
    }
    const lower = text.toLowerCase();
    const like = `%${lower}%`;
    return db
        .prepare(
            `${SELECT_ARCHIVE}
             WHERE lower(a.name) LIKE ? OR lower(a.boss_name) LIKE ? OR CAST(a.boss_id AS TEXT) = ?
             ORDER BY
                 CASE WHEN lower(a.name) = ? THEN 0 ELSE 1 END,
                 CASE WHEN lower(a.boss_name) = ? THEN 0 ELSE 1 END,
                 datetime(a.created_at) DESC,
                 a.id DESC
             LIMIT ?`
        )
        .all(like, like, text, lower, lower, safeLimit)
        .map(parseRow);
}

function getArchivedDeck(id) {
    const safeId = Number(id);
    if (!Number.isInteger(safeId) || safeId <= 0) return null;
    const row = db.prepare(`${SELECT_ARCHIVE} WHERE a.id = ?`).get(safeId);
    return parseRow(row);
}
