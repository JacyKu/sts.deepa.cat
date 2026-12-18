import { NextResponse } from 'next/server';
import { restoreCustomItem } from '../../../../../../lib/sts-builds';
import { getDiscordUser } from '../../../../../../lib/session';
import { sanctionBlock } from '../../../../../../lib/moderation';

export const dynamic = 'force-dynamic';

// Restore a custom item the signed-in account deleted within the restore window.
export async function POST(request, { params }) {
    const p = await params;
    const user = await getDiscordUser();
    if (!user) {
        return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    }
    const blocked = sanctionBlock(user);
    if (blocked) return blocked;
    const restored = restoreCustomItem(p.id, user.id);
    if (!restored) {
        return NextResponse.json({ error: 'item not found' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, item: restored });
}
