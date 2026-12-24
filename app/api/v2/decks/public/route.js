import { NextResponse } from 'next/server';
import { listPublicDecks } from '../../../../../lib/sts-decks';
import { publicAuthorAvatar } from '../../../../../lib/sts-builds';
import { getPublicProfileNamesByUserIds } from '../../../../../lib/profiles';
import { publicCacheHeaders } from '../../../../../lib/http-cache';

// Public Deck Database listing:
// /api/v2/decks/public?q=&author=&sort=&page=&limit=
// No auth required. Only public, non-deleted decks of live accounts are
// returned; anonymous decks omit all author identifiers.
export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const result = listPublicDecks({
        q: searchParams.get('q') || null,
        author: searchParams.get('author') || null,
        sort: searchParams.get('sort') || 'updated',
        page: searchParams.get('page') || '1',
        limit: searchParams.get('limit') || '24',
    });
    const profileNames = getPublicProfileNamesByUserIds(
        result.decks.filter((deck) => deck.anonymous !== 1).map((deck) => deck.user_id)
    );
    const decks = result.decks.map((deck) => {
        const anonymous = deck.anonymous === 1;
        const state = deck.parsedState || { deck: {}, standardRules: true, cardArt: {} };
        const cardCount = Object.values(state.deck || {}).reduce(
            (sum, copies) => sum + (Number(copies) || 0),
            0
        );
        return {
            id: deck.id,
            name: deck.name || null,
            state: {
                deck: state.deck || {},
                standardRules: state.standardRules !== false,
                cardArt: state.cardArt || {},
            },
            cardCount,
            revision: deck.revision || 1,
            anonymous,
            authorName: anonymous ? null : deck.author_name || null,
            // No account id in the response: avatars are resolved server-side.
            authorAvatar: anonymous ? null : publicAuthorAvatar(deck.user_id, deck.author_avatar),
            authorProfile: anonymous
                ? null
                : profileNames.get(String(deck.user_id)) || null,
            updatedAt: deck.updated_at,
            createdAt: deck.created_at,
            url: `/d/${deck.id}`,
        };
    });
    return NextResponse.json(
        { decks, hasMore: result.hasMore },
        {
            headers: publicCacheHeaders(
                'public, max-age=0, must-revalidate',
                'public, max-age=30, stale-while-revalidate=300'
            ),
        }
    );
}
