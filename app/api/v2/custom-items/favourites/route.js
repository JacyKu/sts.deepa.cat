import { NextResponse } from 'next/server';
import { listFavouriteCustomItems } from '../../../../../lib/sts-builds';
import { getDiscordUser } from '../../../../../lib/session';
import { ITEM_TYPE_TOKEN_GROUPS } from '../../../../_src/utils/customItemTypes';

// The signed-in user's liked custom items (paged, optional name search).
export async function GET(request) {
    const user = await getDiscordUser();
    if (!user) {
        return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    }
    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type') || null;
    const expanded = type && ITEM_TYPE_TOKEN_GROUPS[type] ? ITEM_TYPE_TOKEN_GROUPS[type] : null;
    const result = listFavouriteCustomItems({
        q: searchParams.get('q') || null,
        author: searchParams.get('author') || null,
        type: expanded ? null : type,
        types: expanded,
        sort: searchParams.get('sort') || 'top',
        page: searchParams.get('page') || '1',
        limit: searchParams.get('limit') || '24',
        userId: user.id,
    });
    return NextResponse.json({
        items: result.items.map((item) => ({ ...item, myFavourite: true })),
        hasMore: result.hasMore,
    });
}
