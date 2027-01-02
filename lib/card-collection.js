import { getDb } from './sts-builds.js';

// Per-account Runestone card ownership checklist. Cards themselves come from
// the public API, so only the numeric card IDs are stored here.
const db = getDb();

db.exec(`
  CREATE TABLE IF NOT EXISTS user_owned_cards (
    user_id TEXT NOT NULL,
    card_id INTEGER NOT NULL,
    owned_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, card_id)
  );
  CREATE INDEX IF NOT EXISTS idx_user_owned_cards_user ON user_owned_cards(user_id);
`);

function cleanCardId(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 && id <= 9999999 ? id : null;
}

export function listOwnedCardIds(userId) {
    if (!userId) return [];
    return db
        .prepare('SELECT card_id FROM user_owned_cards WHERE user_id = ? ORDER BY card_id')
        .all(userId)
        .map((row) => Number(row.card_id));
}

export function setCardOwned(userId, cardId, owned) {
    if (!userId) return null;
    const id = cleanCardId(cardId);
    if (!id) return null;
    if (owned) {
        db.prepare('INSERT OR IGNORE INTO user_owned_cards (user_id, card_id) VALUES (?, ?)').run(userId, id);
    } else {
        db.prepare('DELETE FROM user_owned_cards WHERE user_id = ? AND card_id = ?').run(userId, id);
    }
    return listOwnedCardIds(userId);
}

export function replaceOwnedCardIds(userId, cardIds) {
    if (!userId || !Array.isArray(cardIds) || cardIds.length > 20000) return null;
    const ids = new Set();
    for (const value of cardIds) {
        const id = cleanCardId(value);
        if (!id) return null;
        ids.add(id);
    }

    db.transaction(() => {
        const existing = new Set(listOwnedCardIds(userId));
        const remove = db.prepare('DELETE FROM user_owned_cards WHERE user_id = ? AND card_id = ?');
        for (const id of existing) {
            if (!ids.has(id)) remove.run(userId, id);
        }
        const insert = db.prepare('INSERT OR IGNORE INTO user_owned_cards (user_id, card_id) VALUES (?, ?)');
        for (const id of ids) {
            if (!existing.has(id)) insert.run(userId, id);
        }
    })();
    return listOwnedCardIds(userId);
}

// Adds cards to the checklist without removing anything already owned. The mod
// uploads whatever page of Card Storage is open, so repeated uploads must
// accumulate instead of replacing the previous set.
export function addOwnedCardIds(userId, cardIds) {
    if (!userId || !Array.isArray(cardIds) || cardIds.length > 20000) return null;
    const ids = new Set();
    for (const value of cardIds) {
        const id = cleanCardId(value);
        if (!id) return null;
        ids.add(id);
    }

    const insert = db.prepare('INSERT OR IGNORE INTO user_owned_cards (user_id, card_id) VALUES (?, ?)');
    db.transaction(() => {
        for (const id of ids) insert.run(userId, id);
    })();
    return listOwnedCardIds(userId);
}

export function deleteOwnedCardsForUser(userId) {
    if (!userId) return false;
    db.prepare('DELETE FROM user_owned_cards WHERE user_id = ?').run(userId);
    return true;
}
