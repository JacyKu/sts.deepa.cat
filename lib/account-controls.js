import { deleteUserData, getDb } from './sts-builds.js';
import { deleteDeckUserData } from './sts-decks.js';
import { deleteOwnedCardsForUser } from './card-collection.js';
import { getCloudSettings } from './cloud-settings.js';

// Account-level controls: session revocation, the 30-day account delete /
// restore cycle, and full account data export.

export const ACCOUNT_RESTORE_DAYS = 30;

const db = getDb();

function parseJson(value, fallback = null) {
    if (typeof value !== 'string') return value ?? fallback;
    try {
        return JSON.parse(value);
    } catch {
        return value;
    }
}

function safeAll(sql, ...params) {
    try {
        return db.prepare(sql).all(...params);
    } catch {
        return [];
    }
}

function safeGet(sql, ...params) {
    try {
        return db.prepare(sql).get(...params) || null;
    } catch {
        return null;
    }
}

export function getUserAccountControlState(userId) {
    if (!userId) return { sessionVersion: 1, deletedAt: null };
    const row = safeGet('SELECT session_version, deleted_at FROM users WHERE discord_id = ?', userId);
    if (!row) return { sessionVersion: 1, deletedAt: null };
    return {
        sessionVersion: Number(row.session_version) || 1,
        deletedAt: row.deleted_at || null,
    };
}

export function getUserSessionVersion(userId) {
    return getUserAccountControlState(userId).sessionVersion;
}

export function bumpUserSessionVersion(userId) {
    if (!userId) return 1;
    db.prepare('INSERT INTO users (discord_id) VALUES (?) ON CONFLICT(discord_id) DO NOTHING').run(userId);
    db.prepare(
        "UPDATE users SET session_version = session_version + 1, updated_at = datetime('now') WHERE discord_id = ?"
    ).run(userId);
    return getUserSessionVersion(userId);
}

export function getDeletedUserAccount(userId) {
    if (!userId) return null;
    const row = safeGet(
        `SELECT discord_id, deleted_at,
                datetime(deleted_at, '+${ACCOUNT_RESTORE_DAYS} days') AS restore_until,
                (datetime(deleted_at, '+${ACCOUNT_RESTORE_DAYS} days') <= datetime('now')) AS expired
         FROM users
         WHERE discord_id = ? AND deleted_at IS NOT NULL`,
        userId
    );
    if (!row) return null;
    return {
        deletedAt: row.deleted_at,
        restoreUntil: row.restore_until,
        restoreDays: ACCOUNT_RESTORE_DAYS,
        expired: Boolean(row.expired),
    };
}

export function softDeleteUserAccount(userId) {
    if (!userId) return { error: 'not_authenticated' };
    db.prepare('INSERT INTO users (discord_id) VALUES (?) ON CONFLICT(discord_id) DO NOTHING').run(userId);
    const result = db
        .prepare(
            `UPDATE users
             SET deleted_at = datetime('now'), updated_at = datetime('now'),
                 session_version = session_version + 1
             WHERE discord_id = ? AND deleted_at IS NULL`
        )
        .run(userId);
    if (!result.changes) {
        const existing = getDeletedUserAccount(userId);
        if (existing) return { ok: true, ...existing };
        return { error: 'not_found' };
    }
    const deleted = getDeletedUserAccount(userId);
    return { ok: true, ...deleted };
}

export function restoreUserAccount(userId) {
    if (!userId) return { error: 'not_authenticated' };
    const deleted = getDeletedUserAccount(userId);
    if (!deleted) return { error: 'not_deleted' };
    if (deleted.expired) return { error: 'expired' };
    const result = db
        .prepare(
            `UPDATE users
             SET deleted_at = NULL, updated_at = datetime('now'),
                 session_version = session_version + 1
             WHERE discord_id = ? AND deleted_at IS NOT NULL`
        )
        .run(userId);
    if (!result.changes) return { error: 'not_deleted' };
    return { ok: true, sessionVersion: getUserSessionVersion(userId) };
}

// Permanently remove accounts whose 30-day restore window has passed.
export function purgeExpiredDeletedAccounts({ days = ACCOUNT_RESTORE_DAYS } = {}) {
    const span = `-${Math.max(1, Number(days) || ACCOUNT_RESTORE_DAYS)} days`;
    const rows = safeAll(
        "SELECT discord_id FROM users WHERE deleted_at IS NOT NULL AND deleted_at < datetime('now', ?)",
        span
    );
    for (const row of rows) {
        deleteDeckUserData(row.discord_id);
        deleteOwnedCardsForUser(row.discord_id);
        deleteUserData(row.discord_id);
    }
    return rows.length;
}

// Everything tied to the account, returned as one downloadable JSON document.
export function buildAccountExport(userId) {
    if (!userId) return null;
    const now = new Date().toISOString();
    const account = safeGet('SELECT * FROM users WHERE discord_id = ?', userId);
    const minecraftLinks = safeAll(
        'SELECT uuid, discord_id, created_at, updated_at FROM minecraft_links WHERE discord_id = ?',
        userId
    );
    const sanctions = safeAll('SELECT * FROM user_sanctions WHERE discord_id = ?', userId);
    const moderator = safeGet('SELECT * FROM moderators WHERE discord_id = ?', userId);
    const profiles = safeAll('SELECT * FROM user_profiles WHERE user_id = ?', userId).map((row) => ({
        ...row,
        nicknames: parseJson(row.nicknames, []),
        featured_builds: parseJson(row.featured_builds, []),
    }));
    const profileIds = profiles.map((row) => row.id);
    const playerClaims = profileIds.flatMap((profileId) =>
        safeAll('SELECT * FROM profile_player_claims WHERE profile_id = ?', profileId)
    );
    const uploadedAvatars = safeAll(
        'SELECT id, user_id, mime, data, created_at FROM user_avatars WHERE user_id = ?',
        userId
    ).map((row) => ({
        id: row.id,
        user_id: row.user_id,
        mime: row.mime,
        created_at: row.created_at,
        size: row.data ? row.data.length : 0,
        dataBase64: row.data ? Buffer.from(row.data).toString('base64') : null,
    }));
    const builds = safeAll('SELECT * FROM builds WHERE user_id = ? ORDER BY created_at ASC', userId).map((row) => ({
        ...row,
        state: parseJson(row.state, null),
    }));
    const buildRevisions = safeAll(
        `SELECT br.build_id, br.revision, br.state, br.name, br.created_at
         FROM build_revisions br
         JOIN builds b ON b.id = br.build_id
         WHERE b.user_id = ?
         ORDER BY br.build_id, br.revision`,
        userId
    ).map((row) => ({ ...row, state: parseJson(row.state, null) }));
    const decks = safeAll('SELECT * FROM decks WHERE user_id = ? ORDER BY created_at ASC', userId).map((row) => ({
        ...row,
        state: parseJson(row.state, null),
    }));
    const deckRevisions = safeAll(
        `SELECT dr.deck_id, dr.revision, dr.state, dr.name, dr.created_at
         FROM deck_revisions dr
         JOIN decks d ON d.id = dr.deck_id
         WHERE d.user_id = ?
         ORDER BY dr.deck_id, dr.revision`,
        userId
    ).map((row) => ({ ...row, state: parseJson(row.state, null) }));
    const customItems = safeAll('SELECT * FROM custom_items WHERE user_id = ? ORDER BY created_at ASC', userId).map(
        (row) => ({
            ...row,
            stats_json: parseJson(row.stats_json, {}),
            stat_colors_json: parseJson(row.stat_colors_json, {}),
        })
    );
    const skillSets = safeAll('SELECT * FROM skill_sets WHERE user_id = ? ORDER BY created_at ASC', userId).map(
        (row) => ({ ...row, payload: parseJson(row.payload, null) })
    );
    const favourites = {
        builds: safeAll('SELECT * FROM build_favourites WHERE user_id = ?', userId),
        items: safeAll('SELECT * FROM item_favourites WHERE user_id = ?', userId),
        customItems: safeAll('SELECT * FROM custom_item_favourites WHERE user_id = ?', userId),
    };
    const pollOptions = safeAll('SELECT * FROM poll_options WHERE submitted_by = ?', userId);
    const pollVotes = safeAll('SELECT * FROM poll_votes WHERE user_id = ?', userId);
    const polls = safeAll('SELECT * FROM polls WHERE created_by = ?', userId);
    const archiveDecks = safeAll('SELECT * FROM runestone_archive_decks WHERE author_id = ?', userId);
    const ownedCards = safeAll('SELECT card_id, owned_at FROM user_owned_cards WHERE user_id = ? ORDER BY card_id', userId);
    const cloudSettings = getCloudSettings(userId);

    return {
        exportedAt: now,
        account,
        sanctions,
        moderator,
        minecraftLinks,
        profiles,
        playerClaims,
        uploadedAvatars,
        cloudSettings,
        builds,
        buildRevisions,
        decks,
        deckRevisions,
        customItems,
        skillSets,
        favourites,
        pollOptions,
        pollVotes,
        polls,
        runestoneArchiveDecks: archiveDecks,
        ownedCards,
    };
}
