import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { listDecksByUser } from '../../../../../lib/sts-decks';
import { getCardAuthorName, getStsUserProfile, publicAuthorAvatar } from '../../../../../lib/sts-builds';

// Bot-only: the Discord bot lists a Discord user's saved decks (public and
// private) for deck autocomplete/selection.
//   GET /api/v2/decks/by-user?discord_id=...
//   Authorization: Bearer <STS_BOT_API_KEY>
//
// Discord user ids are global and are stored as decks.user_id (a later OAuth
// account creation matches automatically), so the bot can query the same id
// the user interacts with. Only the bot holding the shared secret may ask -
// nobody else can enumerate another user's decks.
export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const discordId = searchParams.get('discord_id') || '';
    if (!/^[0-9]+$/.test(discordId)) {
        return NextResponse.json({ error: 'invalid discord_id' }, { status: 400 });
    }

    const expected = process.env.STS_BOT_API_KEY;
    if (!expected) {
        return NextResponse.json({ error: 'not configured' }, { status: 503 });
    }
    const auth = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (!auth || !timingSafeEqualStr(auth, expected)) {
        return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }

    const profile = getStsUserProfile(discordId);
    const accountName = profile ? profile.name || null : null;
    const accountAvatar = profile && profile.avatar ? publicAuthorAvatar(discordId, profile.avatar) : null;

    const decks = listDecksByUser(discordId).map((row) => {
        const revision = row.revision || 1;
        const state = row.parsedState || { deck: {}, standardRules: true, cardArt: {} };
        const cardCount = Object.values(state.deck || {}).reduce(
            (sum, copies) => sum + (Number(copies) || 0),
            0
        );
        const anonymous = row.anonymous === 1;
        return {
            id: row.id,
            name: row.name || null,
            state,
            cardCount,
            revision,
            isPublic: row.is_public === 1,
            anonymous,
            authorName: anonymous ? null : row.author_name || getCardAuthorName(discordId, accountName),
            authorAvatar: anonymous
                ? null
                : accountAvatar || publicAuthorAvatar(discordId, row.author_avatar),
            url: `/d/${row.id}`,
            updatedAt: row.updated_at,
            createdAt: row.created_at,
        };
    });

    return NextResponse.json({ decks });
}

function timingSafeEqualStr(a, b) {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
}
