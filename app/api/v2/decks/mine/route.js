import { NextResponse } from 'next/server';
import { listDecksByUser } from '../../../../../lib/sts-decks';
import { getDiscordUser, resolveProfileAvatar } from '../../../../../lib/session';
import { getCardAuthorName, publicAuthorAvatar } from '../../../../../lib/sts-builds';
import { getPublicProfileNamesByUserIds } from '../../../../../lib/profiles';

export async function GET() {
    const user = await getDiscordUser();
    if (!user) {
        return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    }
    const profileNames = getPublicProfileNamesByUserIds([user.id]);
    const authorProfile = profileNames.get(String(user.id)) || null;
    const accountAvatar = resolveProfileAvatar(user)?.avatarUrl || null;
    const decks = listDecksByUser(user.id).map((row) => {
        const revision = row.revision || 1;
        const cardCount = Object.values(row.parsedState.deck || {}).reduce(
            (sum, copies) => sum + (Number(copies) || 0),
            0
        );
        const anonymous = row.anonymous === 1;
        return {
            id: row.id,
            name: row.name || null,
            authorName: anonymous
                ? null
                : row.author_name || getCardAuthorName(user.id, user.globalName || user.username || null),
            authorAvatar: anonymous
                ? null
                : accountAvatar || publicAuthorAvatar(user.id, row.author_avatar),
            authorProfile: anonymous ? null : authorProfile,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
            revision,
            state: row.parsedState,
            cardCount,
            savedToAccount: true,
            url: `/d/${row.id}`,
        };
    });
    return NextResponse.json({ decks });
}
