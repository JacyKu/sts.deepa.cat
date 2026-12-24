import { NextResponse } from 'next/server';
import { getDiscordUser } from '../../../../../lib/session';
import { getPoll } from '../../../../../lib/polls';

export const dynamic = 'force-dynamic';

// GET /api/v2/polls/<id> -> { poll, viewer }
export async function GET(_request, { params }) {
    const { id } = await params;
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
        return NextResponse.json({ error: 'poll not found' }, { status: 404 });
    }
    const user = await getDiscordUser();
    const poll = getPoll(numericId, user ? user.id : null);
    if (!poll) {
        return NextResponse.json({ error: 'poll not found' }, { status: 404 });
    }
    return NextResponse.json({
        poll,
        viewer: user ? { id: user.id, name: user.globalName || user.username || user.id } : null,
    });
}
