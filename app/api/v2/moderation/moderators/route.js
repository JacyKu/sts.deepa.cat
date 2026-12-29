import { NextResponse } from 'next/server';
import { getModerationUser } from '../../../../../lib/sts-builds';
import {
    addModerator,
    isEnvModerator,
    listModerators,
    removeModerator,
    requireModerator,
} from '../../../../../lib/moderation';
import { bodyTooLarge, tooLargeJson } from '../../../../../lib/request-guards';

// Moderator-only management of accounts that can access the moderation tools.
export const dynamic = 'force-dynamic';

const DISCORD_ID_RE = /^\d{5,32}$/;

async function readUserId(request) {
    const body = await request.json().catch(() => null);
    const id = body && typeof body.userId === 'string' ? body.userId.trim() : '';
    return DISCORD_ID_RE.test(id) ? id : null;
}

export async function GET() {
    const { error } = await requireModerator();
    if (error) return error;
    return NextResponse.json({ moderators: listModerators() });
}

export async function POST(request) {
    const { user, error } = await requireModerator();
    if (error) return error;
    if (!isEnvModerator(String(user.id))) {
        return NextResponse.json({ error: 'Only server moderators can manage moderators.' }, { status: 403 });
    }
    if (bodyTooLarge(request)) return tooLargeJson();
    const id = await readUserId(request);
    if (!id) return NextResponse.json({ error: 'invalid user id' }, { status: 400 });
    if (!getModerationUser(id)) {
        return NextResponse.json({ error: 'unknown user' }, { status: 404 });
    }
    addModerator(id, user.id);
    return NextResponse.json({ moderators: listModerators() });
}

export async function DELETE(request) {
    const { user, error } = await requireModerator();
    if (error) return error;
    if (!isEnvModerator(String(user.id))) {
        return NextResponse.json({ error: 'Only server moderators can manage moderators.' }, { status: 403 });
    }
    if (bodyTooLarge(request)) return tooLargeJson();
    const id = await readUserId(request);
    if (!id) return NextResponse.json({ error: 'invalid user id' }, { status: 400 });
    if (isEnvModerator(id)) {
        return NextResponse.json({ error: 'server moderator' }, { status: 400 });
    }
    removeModerator(id, user.id);
    return NextResponse.json({ moderators: listModerators() });
}
