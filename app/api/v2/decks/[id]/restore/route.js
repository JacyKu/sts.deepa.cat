import { NextResponse } from 'next/server';
import { restoreDeck } from '../../../../../../lib/sts-decks';
import { getDiscordUser } from '../../../../../../lib/session';
import { sanctionBlock } from '../../../../../../lib/moderation';

export const dynamic = 'force-dynamic';

export async function POST(request, { params }) {
    const p = await params;
    const user = await getDiscordUser();
    if (!user) {
        return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    }
    const blocked = sanctionBlock(user);
    if (blocked) return blocked;
    const restored = restoreDeck(p.id, user.id);
    if (!restored) {
        return NextResponse.json({ error: 'deck not found' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, deck: restored });
}
