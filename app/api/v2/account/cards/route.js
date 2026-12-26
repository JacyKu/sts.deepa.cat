import { NextResponse } from 'next/server';
import { listOwnedCardIds, setCardOwned } from '../../../../../lib/card-collection';
import { getDiscordUser } from '../../../../../lib/session';
import { sanctionBlock } from '../../../../../lib/moderation';
import { bodyTooLarge, tooLargeJson } from '../../../../../lib/request-guards';

export const dynamic = 'force-dynamic';

export async function GET() {
    const user = await getDiscordUser();
    if (!user) return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    return NextResponse.json({ ownedCardIds: listOwnedCardIds(user.id) });
}

export async function PUT(request) {
    const user = await getDiscordUser();
    if (!user) return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    const blocked = sanctionBlock(user);
    if (blocked) return blocked;
    if (bodyTooLarge(request)) return tooLargeJson();
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || typeof body.owned !== 'boolean') {
        return NextResponse.json({ error: 'invalid request' }, { status: 400 });
    }
    const ownedCardIds = setCardOwned(user.id, body.cardId, body.owned);
    if (!ownedCardIds) return NextResponse.json({ error: 'invalid card' }, { status: 400 });
    return NextResponse.json({ ownedCardIds });
}
