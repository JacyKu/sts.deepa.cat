import crypto from 'node:crypto';
import {
    customItemsForBuilds,
    getBuild,
    getDb,
    getFavouriteState,
    getStsUserProfile,
    listFavouriteBuilds,
    listLinksForDiscord,
    listPublicBuildsByUser,
    listPublicCustomItemsByUser,
    publicAuthorAvatar,
    refreshAuthorSnapshots,
} from './sts-builds.js';
import { listPublicDecksByUser } from './sts-decks.js';
import { getMinecraftProfile, minecraftAvatarUrl } from './minecraft-profile.js';
import { findPlayerLeaderboards, resolveMinecraftUuidToName } from './leaderboard-cache.js';
import { refreshLiveBuildSummaries } from './build-summaries.js';
import { getBuildTokenVersion } from '../app/_src/utils/builder/buildUrlCodec.js';
import { isModerator, isSiteOwner } from './moderation.js';
import { hasBadWords } from './public-builds.js';

const PROFILE_NAME_MAX = 24;
const PROFILE_NAME_MIN = 3;
const PROFILE_NAME_MIN_MODERATOR = 2;
const PROFILE_RESTORE_DAYS = 30;
const MAX_FEATURED_BUILDS = 3;
const MAX_PROFILE_NAMES = 3;
const MAX_PROFILE_NICKNAMES = MAX_PROFILE_NAMES - 1;
const PROFILE_PRONOUNS_MAX = 24;
export const MAX_PLAYER_CLAIMS = 1;

const NAME_RE = /^[A-Za-z0-9_-]+$/;
const PRONOUN_PART_RE = /^[\p{L}\p{M}][\p{L}\p{M}' .-]*$/u;

const db = getDb();

function cleanName(name, { allowShortName = false } = {}) {
    if (typeof name !== 'string') return null;
    const trimmed = name.trim();
    const min = allowShortName ? PROFILE_NAME_MIN_MODERATOR : PROFILE_NAME_MIN;
    if (trimmed.length < min || trimmed.length > PROFILE_NAME_MAX) return null;
    if (!NAME_RE.test(trimmed)) return null;
    return trimmed;
}

// Nicknames are display names shown on the profile. They can contain spaces
// but no control characters, and the primary profile name is always the first
// of the three names.
function cleanNickname(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.replace(/\s+/g, ' ').trim();
    if (!trimmed || trimmed.length > PROFILE_NAME_MAX) return null;
    if (/[\u0000-\u001f\u007f]/.test(trimmed)) return null;
    return trimmed;
}

function parseNicknames(value) {
    try {
        const parsed = JSON.parse(value || '[]');
        if (!Array.isArray(parsed)) return [];
        return parsed.map(cleanNickname).filter(Boolean).slice(0, MAX_PROFILE_NICKNAMES);
    } catch {
        return [];
    }
}

function parseFeatured(value) {
    try {
        const parsed = JSON.parse(value || '[]');
        return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string').slice(0, MAX_FEATURED_BUILDS) : [];
    } catch {
        return [];
    }
}

// Pronouns are stored as "pronoun/pronoun" or a single pronoun ("pronoun/" is
// accepted and normalised to "pronoun"). Empty clears the field.
function cleanPronouns(value) {
    if (value === null || value === undefined) return '';
    if (typeof value !== 'string') return null;
    const trimmed = value.replace(/\s+/g, ' ').trim();
    if (!trimmed) return '';
    if (trimmed.length > PROFILE_PRONOUNS_MAX) return null;
    if (/[\u0000-\u001f\u007f]/.test(trimmed)) return null;
    const parts = trimmed.split('/');
    if (parts.length > 2) return null;
    const first = parts[0].trim();
    const second = (parts[1] || '').trim();
    if (!first || !PRONOUN_PART_RE.test(first)) return null;
    if (second && !PRONOUN_PART_RE.test(second)) return null;
    const normalized = second ? `${first}/${second}` : first;
    if (normalized.length > PROFILE_PRONOUNS_MAX) return null;
    return normalized;
}

function cleanPlayerName(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > 64) return null;
    if (/[\u0000-\u001f\u007f]/.test(trimmed)) return null;
    return trimmed;
}

function serializePlayerClaim(row) {
    return { playerName: row.player_name, createdAt: row.created_at };
}

export function listProfilePlayerClaims(profileId) {
    if (!profileId) return [];
    return db
        .prepare(
            'SELECT player_name, created_at FROM profile_player_claims WHERE profile_id = ? ORDER BY created_at ASC, player_name ASC'
        )
        .all(profileId)
        .map(serializePlayerClaim);
}

export function claimProfilePlayerName(userId, playerName) {
    if (!userId) return { error: 'not_authenticated' };
    const profile = getProfileByUserId(userId);
    if (!profile) return { error: 'profile_required' };
    const clean = cleanPlayerName(playerName);
    if (!clean) return { error: 'invalid_name' };
    const existing = db
        .prepare(
            'SELECT profile_id, player_name, created_at FROM profile_player_claims WHERE player_name = ? COLLATE NOCASE'
        )
        .get(clean);
    if (existing) {
        if (existing.profile_id === profile.id) {
            return { claim: serializePlayerClaim(existing), claims: listProfilePlayerClaims(profile.id) };
        }
        return { error: 'player_claimed' };
    }
    const count = db.prepare('SELECT COUNT(*) AS c FROM profile_player_claims WHERE profile_id = ?').get(profile.id).c;
    if (count >= MAX_PLAYER_CLAIMS) return { error: 'claim_limit', limit: MAX_PLAYER_CLAIMS };
    try {
        db.prepare('INSERT INTO profile_player_claims (profile_id, player_name) VALUES (?, ?)').run(profile.id, clean);
    } catch (error) {
        if (String(error && error.message).includes('UNIQUE')) return { error: 'player_claimed' };
        throw error;
    }
    return {
        claim: { playerName: clean, createdAt: new Date().toISOString() },
        claims: listProfilePlayerClaims(profile.id),
    };
}

export function unclaimProfilePlayerName(userId, playerName) {
    if (!userId) return { error: 'not_authenticated' };
    const profile = getProfileByUserId(userId);
    if (!profile) return { error: 'profile_required' };
    const clean = cleanPlayerName(playerName);
    if (!clean) return { error: 'invalid_name' };
    const result = db
        .prepare('DELETE FROM profile_player_claims WHERE profile_id = ? AND player_name = ? COLLATE NOCASE')
        .run(profile.id, clean);
    return { ok: true, removed: result.changes > 0, claims: listProfilePlayerClaims(profile.id) };
}

function serializeProfile(row) {
    if (!row) return null;
    return {
        id: row.id,
        name: row.name,
        isPublic: row.is_public === 1,
        showLeaderboards: row.show_leaderboards === 1,
        showFavouriteBuilds: row.show_favourite_builds === 1,
        showPublicBuilds: row.show_public_builds === 1,
        showDecks: row.show_decks === 1,
        showCustomItems: row.show_custom_items === 1,
        showMinecraft: row.show_minecraft === 1,
        displayName: row.display_name || row.name,
        showDisplayNameOnCards: row.show_display_name_on_cards === 1,
        isSpecial: row.is_special === 1,
        isContributor: row.is_contributor === 1,
        pronouns: row.pronouns || '',
        nicknames: parseNicknames(row.nicknames),
        featuredBuilds: parseFeatured(row.featured_builds),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    };
}

export function getProfileByUserId(userId) {
    if (!userId) return null;
    return db.prepare('SELECT * FROM user_profiles WHERE user_id = ? AND deleted_at IS NULL').get(userId) || null;
}

// Public profile URL names keyed by account id, for linking build cards to
// their author's profile. Only active public profiles of live accounts count.
export function getPublicProfileNamesByUserIds(userIds) {
    const ids = [
        ...new Set(
            (Array.isArray(userIds) ? userIds : [])
                .filter((id) => id !== null && id !== undefined && id !== '')
                .map(String)
        ),
    ];
    if (ids.length === 0) return new Map();
    const placeholders = ids.map(() => '?').join(',');
    const rows = db
        .prepare(
            `SELECT p.user_id, p.name FROM user_profiles p
             WHERE p.deleted_at IS NULL AND p.is_public = 1
               AND p.user_id IN (${placeholders})
               AND NOT EXISTS (
                   SELECT 1 FROM users u
                   WHERE u.discord_id = p.user_id AND u.deleted_at IS NOT NULL
               )`
        )
        .all(...ids);
    return new Map(rows.map((row) => [String(row.user_id), row.name]));
}

function getProfileByName(name) {
    if (typeof name !== 'string' || !name.trim()) return null;
    return (
        db
            .prepare(
                `SELECT * FROM user_profiles
                 WHERE name = ? COLLATE NOCASE AND deleted_at IS NULL
                   AND NOT EXISTS (
                       SELECT 1 FROM users u
                       WHERE u.discord_id = user_profiles.user_id AND u.deleted_at IS NOT NULL
                   )`
            )
            .get(name.trim()) || null
    );
}

// Lightweight profile facts for link embeds/metadata (no leaderboard cache
// or Minecraft lookups): public avatar, join date and visible section counts.
function smallEmbedAvatarUrl(url) {
    if (!url) return null;
    if (url.startsWith('https://cdn.discordapp.com/avatars/')) {
        return /[?&]size=\d+/.test(url)
            ? url.replace(/([?&]size=)\d+/, (_, prefix) => `${prefix}128`)
            : `${url}${url.includes('?') ? '&' : '?'}size=128`;
    }
    if (url.startsWith('/api/v2/account/avatars/')) {
        return `${url}${url.includes('?') ? '&' : '?'}size=128`;
    }
    return url;
}

export function getProfileEmbedInfo(name) {
    const row = getProfileByName(name);
    if (!row || row.is_public !== 1) return null;
    const user = getStsUserProfile(row.user_id);
    const avatarUrl =
        smallEmbedAvatarUrl(publicAuthorAvatar(row.user_id, user && user.avatar ? user.avatar : null)) || null;
    const count = (sql, ...params) => db.prepare(sql).get(...params).c;
    const counts = {
        publicBuilds:
            row.show_public_builds === 1
                ? count(
                      `SELECT COUNT(*) AS c FROM builds b
                       WHERE b.user_id = ? AND b.is_public = 1 AND b.deleted_at IS NULL
                         AND NOT EXISTS (
                             SELECT 1 FROM users u WHERE u.discord_id = b.user_id AND u.deleted_at IS NOT NULL
                         )`,
                      row.user_id
                  )
                : null,
        favouriteBuilds:
            row.show_favourite_builds === 1
                ? count(
                      `SELECT COUNT(*) AS c FROM build_favourites bf
                       JOIN builds b ON b.id = bf.build_id
                       WHERE bf.user_id = ? AND b.is_public = 1 AND b.deleted_at IS NULL
                         AND NOT EXISTS (
                             SELECT 1 FROM users u WHERE u.discord_id = b.user_id AND u.deleted_at IS NOT NULL
                         )`,
                      row.user_id
                  )
                : null,
        decks:
            row.show_decks === 1
                ? count(
                      'SELECT COUNT(*) AS c FROM decks WHERE user_id = ? AND is_public = 1 AND deleted_at IS NULL',
                      row.user_id
                  )
                : null,
        customItems:
            row.show_custom_items === 1
                ? count(
                      'SELECT COUNT(*) AS c FROM custom_items WHERE user_id = ? AND is_public = 1 AND deleted_at IS NULL',
                      row.user_id
                  )
                : null,
    };
    return {
        name: row.name,
        displayName: row.display_name || row.name,
        avatarUrl,
        createdAt: row.created_at,
        counts,
    };
}

function getDeletedProfileByUserId(userId) {
    if (!userId) return null;
    return (
        db
            .prepare(
                `SELECT *, datetime(deleted_at, '+${PROFILE_RESTORE_DAYS} days') AS restore_until
                 FROM user_profiles
                 WHERE user_id = ? AND deleted_at IS NOT NULL AND deleted_by = ?
                   AND deleted_at >= datetime('now', ?)
                 ORDER BY deleted_at DESC LIMIT 1`
            )
            .get(userId, userId, `-${PROFILE_RESTORE_DAYS} days`) || null
    );
}

function profileNameTaken(name, excludeId = null) {
    const row = excludeId
        ? db
              .prepare(
                  `SELECT 1 FROM user_profiles
                   WHERE name = ? COLLATE NOCASE AND deleted_at IS NULL AND id != ? LIMIT 1`
              )
              .get(name, excludeId)
        : db
              .prepare('SELECT 1 FROM user_profiles WHERE name = ? COLLATE NOCASE AND deleted_at IS NULL LIMIT 1')
              .get(name);
    return Boolean(row);
}

export function createProfile(userId, name, options = {}) {
    if (!userId) return { error: 'not_authenticated' };
    const clean = cleanName(name, options);
    if (!clean) return { error: 'invalid_name' };
    if (hasBadWords(clean)) return { error: 'profanity' };
    if (getProfileByUserId(userId)) return { error: 'already_exists' };
    if (profileNameTaken(clean)) return { error: 'name_taken' };
    try {
        const id = crypto.randomUUID();
        db.transaction(() => {
            // A new profile replaces any deleted one this account still had in
            // its restore window (the old profile is gone for good once a new
            // one is created).
            db.prepare(
                `DELETE FROM profile_player_claims
                 WHERE profile_id IN (SELECT id FROM user_profiles WHERE user_id = ? AND deleted_at IS NOT NULL)`
            ).run(userId);
            db.prepare('DELETE FROM user_profiles WHERE user_id = ? AND deleted_at IS NOT NULL').run(userId);
            db.prepare(
                `INSERT INTO user_profiles (id, user_id, name, created_at, updated_at)
                 VALUES (?, ?, ?, datetime('now'), datetime('now'))`
            ).run(id, userId, clean);
        })();
        refreshAuthorSnapshots(userId);
        return { profile: serializeProfile(getProfileByUserId(userId)) };
    } catch (error) {
        if (String(error && error.message).includes('UNIQUE')) return { error: 'name_taken' };
        throw error;
    }
}

export function updateProfile(userId, patch = {}, options = {}) {
    if (!userId) return { error: 'not_authenticated' };
    const current = getProfileByUserId(userId);
    if (!current) return { error: 'not_found' };
    const sets = [];
    const params = [];

    let nextName = current.name;
    let nameChanged = false;
    if (patch.name !== undefined) {
        const clean = cleanName(patch.name, options);
        if (!clean) return { error: 'invalid_name' };
        if (hasBadWords(clean)) return { error: 'profanity' };
        if (clean.toLowerCase() !== current.name.toLowerCase() && profileNameTaken(clean, current.id)) {
            return { error: 'name_taken' };
        }
        nextName = clean;
        nameChanged = true;
        sets.push('name = ?');
        params.push(clean);
    }

    let nextNicknames = parseNicknames(current.nicknames);
    let nicknamesChanged = false;
    if (patch.nicknames !== undefined) {
        if (!Array.isArray(patch.nicknames)) return { error: 'invalid_nickname' };
        const seen = new Set([nextName.toLowerCase()]);
        const cleaned = [];
        for (const raw of patch.nicknames) {
            if (raw === '') continue;
            const nickname = cleanNickname(raw);
            if (!nickname) return { error: 'invalid_nickname' };
            if (hasBadWords(nickname)) return { error: 'profanity' };
            const key = nickname.toLowerCase();
            if (seen.has(key)) {
                if (key === nextName.toLowerCase()) continue;
                return { error: 'invalid_nickname' };
            }
            seen.add(key);
            cleaned.push(nickname);
        }
        if (cleaned.length > MAX_PROFILE_NICKNAMES) return { error: 'invalid_nickname' };
        nextNicknames = cleaned;
        nicknamesChanged = true;
        sets.push('nicknames = ?');
        params.push(JSON.stringify(cleaned));
    }

    if (patch.displayName !== undefined || nameChanged || nicknamesChanged) {
        const finalNames = [nextName, ...nextNicknames];
        let nextDisplayName;
        if (patch.displayName !== undefined) {
            if (typeof patch.displayName !== 'string' || !patch.displayName.trim()) {
                return { error: 'invalid_display_name' };
            }
            const requested = patch.displayName.trim().toLowerCase();
            nextDisplayName = finalNames.find((value) => value.toLowerCase() === requested);
            if (!nextDisplayName) return { error: 'invalid_display_name' };
        } else {
            const currentDisplay = (current.display_name || '').toLowerCase();
            nextDisplayName = finalNames.find((value) => value.toLowerCase() === currentDisplay) || nextName;
        }
        sets.push('display_name = ?');
        params.push(nextDisplayName);
    }

    if (patch.pronouns !== undefined) {
        const pronouns = cleanPronouns(patch.pronouns);
        if (pronouns === null) return { error: 'invalid_pronouns' };
        sets.push('pronouns = ?');
        params.push(pronouns);
    }

    const flags = [
        ['isPublic', 'is_public'],
        ['showLeaderboards', 'show_leaderboards'],
        ['showFavouriteBuilds', 'show_favourite_builds'],
        ['showPublicBuilds', 'show_public_builds'],
        ['showDecks', 'show_decks'],
        ['showCustomItems', 'show_custom_items'],
        ['showMinecraft', 'show_minecraft'],
        ['showDisplayNameOnCards', 'show_display_name_on_cards'],
    ];
    for (const [key, column] of flags) {
        if (typeof patch[key] === 'boolean') {
            sets.push(`${column} = ?`);
            params.push(patch[key] ? 1 : 0);
        }
    }

    if (patch.featuredBuilds !== undefined) {
        if (!Array.isArray(patch.featuredBuilds)) return { error: 'invalid_featured_build' };
        const unique = [...new Set(patch.featuredBuilds.filter((id) => typeof id === 'string' && id))];
        if (unique.length > MAX_FEATURED_BUILDS) return { error: 'invalid_featured_build' };
        for (const buildId of unique) {
            const build = getBuild(buildId);
            const isOwnBuild = build && build.user_id === userId;
            if (!build || build.is_public !== 1 || (!isOwnBuild && !getFavouriteState(buildId, userId).favourite)) {
                return { error: 'invalid_featured_build' };
            }
        }
        sets.push('featured_builds = ?');
        params.push(JSON.stringify(unique));
    }

    if (sets.length === 0) return { profile: serializeProfile(current) };
    sets.push("updated_at = datetime('now')");
    params.push(current.id);
    try {
        db.prepare(`UPDATE user_profiles SET ${sets.join(', ')} WHERE id = ?`).run(...params);
    } catch (error) {
        if (String(error && error.message).includes('UNIQUE')) return { error: 'name_taken' };
        throw error;
    }
    refreshAuthorSnapshots(userId);
    return { profile: serializeProfile(getProfileByUserId(userId)) };
}

// Moderator-only: grant or remove the Special badge on an active profile.
export function setProfileSpecial(userId, special) {
    if (!userId) return null;
    const result = db
        .prepare(
            `UPDATE user_profiles
             SET is_special = ?, updated_at = datetime('now')
             WHERE user_id = ? AND deleted_at IS NULL`
        )
        .run(special ? 1 : 0, userId);
    if (!result.changes) return null;
    return serializeProfile(getProfileByUserId(userId));
}

// Moderator-only: grant or remove the Contributor badge on an active profile.
export function setProfileContributor(userId, contributor) {
    if (!userId) return null;
    const result = db
        .prepare(
            `UPDATE user_profiles
             SET is_contributor = ?, updated_at = datetime('now')
             WHERE user_id = ? AND deleted_at IS NULL`
        )
        .run(contributor ? 1 : 0, userId);
    if (!result.changes) return null;
    return serializeProfile(getProfileByUserId(userId));
}

export function deleteProfile(userId) {
    if (!userId) return { error: 'not_authenticated' };
    const result = db
        .prepare(
            `UPDATE user_profiles
             SET deleted_at = datetime('now'), deleted_by = ?, updated_at = datetime('now')
             WHERE user_id = ? AND deleted_at IS NULL`
        )
        .run(userId, userId);
    if (!result.changes) return { error: 'not_found' };
    refreshAuthorSnapshots(userId);
    return { ok: true };
}

export function restoreProfile(userId) {
    if (!userId) return { error: 'not_authenticated' };
    const row = getDeletedProfileByUserId(userId);
    if (!row) return { error: 'not_found' };
    if (profileNameTaken(row.name, row.id)) return { error: 'name_taken' };
    const result = db
        .prepare(
            `UPDATE user_profiles
             SET deleted_at = NULL, deleted_by = NULL, updated_at = datetime('now')
             WHERE id = ? AND user_id = ? AND deleted_at IS NOT NULL`
        )
        .run(row.id, userId);
    if (!result.changes) return { error: 'not_found' };
    refreshAuthorSnapshots(userId);
    return { profile: serializeProfile(getProfileByUserId(userId)) };
}

export function purgeExpiredDeletedProfiles({ days = PROFILE_RESTORE_DAYS } = {}) {
    const span = `-${Math.max(1, Number(days) || PROFILE_RESTORE_DAYS)} days`;
    return db.transaction(() => {
        db.prepare(
            `DELETE FROM profile_player_claims
             WHERE profile_id IN (
                 SELECT id FROM user_profiles
                 WHERE deleted_at IS NOT NULL AND deleted_at < datetime('now', ?)
             )`
        ).run(span);
        return db
            .prepare("DELETE FROM user_profiles WHERE deleted_at IS NOT NULL AND deleted_at < datetime('now', ?)")
            .run(span).changes;
    })();
}

function serializeBuildChoice(row) {
    return {
        id: row.id,
        name: row.name || null,
        class: row.class_name || null,
        spec: row.spec || null,
        region: row.region || null,
        power: row.power ?? null,
        updatedAt: row.updated_at,
    };
}

// Public own builds the account may pick as featured.
function listProfileOwnBuildChoices(userId) {
    if (!userId) return [];
    return db
        .prepare(
            `SELECT id, name, class_name, spec, region, power, updated_at
             FROM builds
             WHERE user_id = ? AND is_public = 1 AND deleted_at IS NULL
             ORDER BY updated_at DESC`
        )
        .all(userId)
        .map(serializeBuildChoice);
}

// Favourite builds the account may pick as featured (public favourites only,
// since private builds must never appear on a public profile).
function listProfileFavouriteChoices(userId) {
    if (!userId) return [];
    return db
        .prepare(
            `SELECT b.id, b.name, b.class_name, b.spec, b.region, b.power, b.updated_at
             FROM build_favourites bf
             JOIN builds b ON b.id = bf.build_id
             WHERE bf.user_id = ? AND b.is_public = 1 AND b.deleted_at IS NULL
             ORDER BY bf.created_at DESC`
        )
        .all(userId)
        .map(serializeBuildChoice);
}

// Everything the signed-in account needs on the My Account page.
export function getOwnProfileData(userId, { allowShortName = false } = {}) {
    const profile = getProfileByUserId(userId);
    const deleted = profile ? null : getDeletedProfileByUserId(userId);
    return {
        profile: serializeProfile(profile),
        deleted: deleted
            ? {
                  name: deleted.name,
                  deletedAt: deleted.deleted_at,
                  restoreUntil: deleted.restore_until,
              }
            : null,
        restoreDays: PROFILE_RESTORE_DAYS,
        featuredLimit: MAX_FEATURED_BUILDS,
        nameMinLength: allowShortName ? PROFILE_NAME_MIN_MODERATOR : PROFILE_NAME_MIN,
        nameMaxLength: PROFILE_NAME_MAX,
        pronounsMaxLength: PROFILE_PRONOUNS_MAX,
        nicknameLimit: MAX_PROFILE_NICKNAMES,
        playerClaimLimit: MAX_PLAYER_CLAIMS,
        playerClaims: profile ? listProfilePlayerClaims(profile.id) : [],
        ownBuilds: userId ? listProfileOwnBuildChoices(userId) : [],
        favouriteBuilds: userId ? listProfileFavouriteChoices(userId) : [],
    };
}

async function mapPublicBuilds(rows, viewerId = null) {
    if (!Array.isArray(rows) || rows.length === 0) return [];
    const liveRows = await refreshLiveBuildSummaries(rows);
    const customItems = customItemsForBuilds(liveRows);
    const profileNames = getPublicProfileNamesByUserIds(
        liveRows.filter((b) => b.anonymous !== 1).map((b) => b.user_id)
    );
    return liveRows.map((b, i) => ({
        id: b.id,
        name: b.name || null,
        notes: b.notes || null,
        customItems: customItems[i],
        class: b.class_name,
        spec: b.spec,
        region: b.region,
        power: b.power,
        hasCharms: b.has_charms === 1,
        masterworkCount: b.masterwork_count,
        charmCount: b.charm_count,
        ascension: b.ascension,
        enhancementCount: b.enhancement_count,
        skillPointCount: b.skill_point_count,
        itemCount: b.item_count,
        tree: b.cz_tree,
        skillsJson: b.skills_json,
        itemsJson: b.items_json,
        authorName: b.anonymous === 1 ? null : b.author_name,
        authorAvatar: b.anonymous === 1 ? null : publicAuthorAvatar(b.user_id, b.author_avatar),
        authorProfile: b.anonymous === 1 ? null : profileNames.get(String(b.user_id)) || null,
        favouriteCount: b.fav_count,
        myFavourite: viewerId ? Boolean(b.my_fav) : false,
        updatedAt: b.updated_at,
        createdAt: b.created_at,
        url: `/b/v${getBuildTokenVersion(b.token) ?? ''}/${b.id}`,
    }));
}

async function getFeaturedBuilds(userId, ids) {
    if (!Array.isArray(ids) || ids.length === 0) return [];
    const rows = [];
    for (const id of ids.slice(0, MAX_FEATURED_BUILDS)) {
        const row = getBuild(id);
        if (!row || row.is_public !== 1) continue;
        const favourite = getFavouriteState(id, userId);
        if (row.user_id !== userId && !favourite.favourite) continue;
        rows.push({ ...row, fav_count: favourite.count, my_fav: 0 });
    }
    return mapPublicBuilds(rows);
}

// Public profile data for /u/<name> and GET /api/v2/profiles/<name>. Private
// profiles expose only the fact that they exist (plus ownership for the owner).
export async function getPublicProfileBundle(name, { viewerId = null } = {}) {
    const row = getProfileByName(name);
    if (!row) return null;
    const isOwner = Boolean(viewerId && row.user_id === viewerId);
    if (row.is_public !== 1) {
        return { name: row.name, private: true, isOwner };
    }

    const [user, links] = [getStsUserProfile(row.user_id), listLinksForDiscord(row.user_id)];
    const avatarUrl = publicAuthorAvatar(row.user_id, user && user.avatar ? user.avatar : null);
    const showMinecraft = row.show_minecraft === 1;
    // Linked accounts are resolved even when hidden so the leaderboard section
    // can still look up the player's positions, but only exposed when allowed.
    const minecraft = await Promise.all(
        links.map(async (link) => {
            let mcName = null;
            try {
                const profile = await getMinecraftProfile(link.uuid);
                mcName = profile && profile.name ? profile.name : null;
                if (!mcName) mcName = await resolveMinecraftUuidToName(link.uuid);
            } catch {
                mcName = null;
            }
            return { uuid: link.uuid, name: mcName, avatar: minecraftAvatarUrl(link.uuid) };
        })
    );

    const sections = {
        leaderboards: null,
        favouriteBuilds: null,
        publicBuilds: null,
        decks: null,
        customItems: null,
    };

    if (row.show_leaderboards === 1) {
        const claimedNames = listProfilePlayerClaims(row.id).map((claim) => claim.playerName);
        const linkedNames = minecraft.map((entry) => entry.name).filter(Boolean);
        const candidateNames = [];
        const seenNames = new Set();
        for (const name of [...claimedNames, ...linkedNames]) {
            const key = name.toLowerCase();
            if (seenNames.has(key)) continue;
            seenNames.add(key);
            candidateNames.push(name);
        }
        const players = candidateNames.map((playerName) => {
            let boards = [];
            try {
                boards = findPlayerLeaderboards(playerName);
            } catch {
                boards = [];
            }
            return { playerName, boards };
        });
        const primary = players.find((player) => player.boards.length > 0) || players[0] || null;
        sections.leaderboards = {
            playerName: primary ? primary.playerName : null,
            boards: primary ? primary.boards : [],
            players,
        };
    }

    if (row.show_favourite_builds === 1) {
        const { builds } = listFavouriteBuilds({ userId: row.user_id, limit: 50 });
        sections.favouriteBuilds = await mapPublicBuilds(
            builds.filter((b) => b.is_public === 1),
            viewerId
        );
    }

    if (row.show_public_builds === 1) {
        const builds = listPublicBuildsByUser(row.user_id, { limit: 50 });
        sections.publicBuilds = await mapPublicBuilds(builds, viewerId);
    }

    if (row.show_decks === 1) {
        const profileAuthor = row.display_name || row.name;
        sections.decks = listPublicDecksByUser(row.user_id, { limit: 50 }).map((deck) => {
            const revision = deck.revision || 1;
            const parsedState = deck.parsedState || { deck: {}, standardRules: true, cardArt: {} };
            const cardCount = Object.values(parsedState.deck || {}).reduce(
                (sum, copies) => sum + (Number(copies) || 0),
                0
            );
            const anonymous = deck.anonymous === 1;
            return {
                id: deck.id,
                name: deck.name || null,
                createdAt: deck.created_at,
                updatedAt: deck.updated_at,
                revision,
                state: {
                    deck: parsedState.deck || {},
                    standardRules: parsedState.standardRules !== false,
                    cardArt: parsedState.cardArt || {},
                },
                cardCount,
                anonymous,
                authorName: anonymous ? null : deck.author_name || profileAuthor,
                authorAvatar: anonymous ? null : avatarUrl,
                authorProfile: anonymous ? null : row.name,
                url: `/d/${deck.id}`,
            };
        });
    }

    if (row.show_custom_items === 1) {
        sections.customItems = listPublicCustomItemsByUser(row.user_id, { limit: 60 }).map((item) => {
            const { userId, ...publicItem } = item;
            return {
                ...publicItem,
                authorName: item.authorName || row.name,
                authorAvatar: publicAuthorAvatar(userId, item.authorAvatar),
            };
        });
    }

    const featuredIds = parseFeatured(row.featured_builds);
    const featuredBuilds = await getFeaturedBuilds(row.user_id, featuredIds);

    return {
        name: row.name,
        private: false,
        isOwner,
        id: row.id,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        avatarUrl,
        displayName: row.display_name || row.name,
        pronouns: row.pronouns || '',
        nicknames: parseNicknames(row.nicknames),
        isModerator: isModerator(row.user_id),
        isSiteOwner: isSiteOwner(row.user_id),
        isSpecial: row.is_special === 1,
        isContributor: row.is_contributor === 1,
        minecraft: showMinecraft ? minecraft : null,
        featuredBuilds,
        sections,
    };
}
