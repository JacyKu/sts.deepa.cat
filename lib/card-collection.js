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

export function deleteOwnedCardsForUser(userId) {
    if (!userId) return false;
    db.prepare('DELETE FROM user_owned_cards WHERE user_id = ?').run(userId);
    return true;
}
