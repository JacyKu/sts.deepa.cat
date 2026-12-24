import { NextResponse } from 'next/server';
import {
    addStoredModerator,
    getActiveSanction,
    getStsUserProfile,
    listStoredModerators,
    logModeratorChange,
    removeStoredModerator,
} from './sts-builds.js';
import { getDiscordUser } from './session.js';

// Moderation access + sanction guards.
//
//   STS_MODERATOR_IDS - comma (or whitespace) separated Discord IDs allowed
//                       to use the moderation page and API. Unset means only
//                       accounts added through the moderation page can help.
//
// A sanctioned account keeps browsing, but every write (saving or uploading
// builds and custom items, skill sets, profile pictures, new Minecraft links)
// is refused with the reason/expiry; the client shows a banner from the
// session payload.

function envModeratorIds() {
    const raw = process.env.STS_MODERATOR_IDS || '';
    return raw
        .split(/[\s,]+/)
        .map((id) => id.trim())
        .filter(Boolean);
}

export function moderatorIds() {
    return [...new Set([...envModeratorIds(), ...listStoredModerators().map((row) => row.discord_id)])];
}

export function isEnvModerator(discordId) {
    return Boolean(discordId) && envModeratorIds().includes(String(discordId));
}

export function isModerator(discordId) {
    return Boolean(discordId) && moderatorIds().includes(String(discordId));
}

// The site owner gets an Owner badge on their public profile. Configurable
// with STS_OWNER_ID, defaulting to the project's maintainer account.
const DEFAULT_OWNER_ID = '782961559315152916';

export function isSiteOwner(discordId) {
    const ownerId = process.env.STS_OWNER_ID || DEFAULT_OWNER_ID;
    return Boolean(discordId) && String(discordId) === String(ownerId);
}

// Moderator list for the moderation page. `server` marks the IDs configured
// in STS_MODERATOR_IDS, which cannot be removed from the site.
export function listModerators() {
    const serverIds = new Set(envModeratorIds());
    const stored = listStoredModerators();
    const ids = [...new Set([...serverIds, ...stored.map((row) => row.discord_id)])];
    return ids.map((id) => {
        const profile = getStsUserProfile(id);
        return {
            id,
            name: profile ? profile.name : null,
            avatar: profile ? profile.avatar : null,
            server: serverIds.has(id),
        };
    });
}

export function addModerator(discordId, createdBy = null) {
    if (!discordId || isEnvModerator(discordId)) return false;
    const added = addStoredModerator(String(discordId), createdBy);
    if (added) logModeratorChange(String(discordId), createdBy, 'add');
    return added;
}

export function removeModerator(discordId, removedBy = null) {
    if (!discordId || isEnvModerator(discordId)) return false;
    const removed = removeStoredModerator(String(discordId));
    if (removed) logModeratorChange(String(discordId), removedBy, 'remove');
    return removed;
}

// The response to return for a sanctioned account's write, or null when the
// account is allowed to write. Used by session-authenticated routes and by
// the mod upload routes (which resolve the account from the linked UUID).
export function sanctionBlockForId(discordId) {
    if (!discordId) return null;
    const sanction = getActiveSanction(discordId);
    if (!sanction) return null;
    const banned = sanction.kind === 'ban';
    return NextResponse.json(
        {
            error: banned ? 'banned' : 'suspended',
            reason: sanction.reason || null,
            expiresAt: sanction.expires_at || null,
            hint: banned
                ? 'Your STS account has been banned. Contact the staff if you believe this is a mistake.'
                : 'Your STS account is suspended. You can use STS again after the suspension ends.',
        },
        { status: 403 }
    );
}

export function sanctionBlock(user) {
    return user ? sanctionBlockForId(user.id) : null;
}

// Resolves the signed-in moderator for a moderation API route: returns
// { user } or { error: NextResponse }. A moderated account loses the tools
// too - otherwise a sanctioned moderator could keep moderating (and lift
// their own sanction). Another moderator must lift it first.
export async function requireModerator() {
    const user = await getDiscordUser();
    if (!user) {
        return { error: NextResponse.json({ error: 'not authenticated' }, { status: 401 }) };
    }
    if (!isModerator(user.id)) {
        return { error: NextResponse.json({ error: 'forbidden' }, { status: 403 }) };
    }
    const blocked = sanctionBlockForId(user.id);
    if (blocked) return { error: blocked };
    return { user };
}
