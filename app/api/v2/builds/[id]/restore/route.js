import { NextResponse } from 'next/server';
import { restoreBuild } from '../../../../../../lib/sts-builds';
import { getDiscordUser } from '../../../../../../lib/session';
import { sanctionBlock } from '../../../../../../lib/moderation';

export const dynamic = 'force-dynamic';

// Restore a build the signed-in account deleted within the restore window.
export async function POST(request, { params }) {
    const p = await params;
    const user = await getDiscordUser();
    if (!user) {
        return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    }
    const blocked = sanctionBlock(user);
    if (blocked) return blocked;
    const restored = restoreBuild(p.id, user.id);
    if (!restored) {
        return NextResponse.json({ error: 'build not found' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, build: restored });
}
