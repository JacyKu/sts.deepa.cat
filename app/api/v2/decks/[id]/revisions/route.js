import { NextResponse } from 'next/server';
import {
    getDeck,
    listDeckRevisions,
    setDeckRevisionHistoryPublic,
} from '../../../../../../lib/sts-decks';
import { getDiscordUser } from '../../../../../../lib/session';
import { sanctionBlock } from '../../../../../../lib/moderation';
import { bodyTooLarge, tooLargeJson } from '../../../../../../lib/request-guards';

export const dynamic = 'force-dynamic';

function canManageDeck(row, user, creatorToken) {
    const isOwner = Boolean(user && row.user_id && row.user_id === user.id);
    const isCreator = Boolean(!row.user_id && creatorToken && creatorToken === row.creator_token);
    return isOwner || isCreator;
}

export async function GET(request, { params }) {
    const p = await params;
    const row = getDeck(p.id);
    if (!row) return NextResponse.json({ error: 'deck not found' }, { status: 404 });
    const user = await getDiscordUser();
    const creatorToken = request.cookies.get(`sts-deck-owner-${row.id}`)?.value || null;
    const canManage = canManageDeck(row, user, creatorToken);
    const publicHistory = row.revision_history_public === 1;
    if (!canManage && !publicHistory) {
        return NextResponse.json({ error: 'deck not found or not yours' }, { status: 403 });
    }
    const revisions = listDeckRevisions(row.id).map((entry) => ({
        revision: Number(entry.revision),
        name: entry.name || null,
        createdAt: entry.created_at,
    }));
    return NextResponse.json({
        currentRevision: Number(row.revision) || 1,
        publicHistory,
        canManage,
        revisions,
    });
}

export async function PATCH(request, { params }) {
    const p = await params;
    const user = await getDiscordUser();
    const blocked = sanctionBlock(user);
    if (blocked) return blocked;
    if (bodyTooLarge(request)) return tooLargeJson();
    const body = await request.json().catch(() => null);
    if (!body || typeof body.public !== 'boolean') {
        return NextResponse.json({ error: 'public must be a boolean' }, { status: 400 });
    }
    const row = getDeck(p.id);
    if (!row) return NextResponse.json({ error: 'deck not found' }, { status: 404 });
    const creatorToken = request.cookies.get(`sts-deck-owner-${row.id}`)?.value || null;
    if (!canManageDeck(row, user, creatorToken)) {
        return NextResponse.json({ error: 'deck not found or not yours' }, { status: 403 });
    }
    const result = setDeckRevisionHistoryPublic(row.id, {
        userId: user ? user.id : null,
        creatorToken,
        enabled: body.public,
    });
    if (!result) return NextResponse.json({ error: 'deck not found or not yours' }, { status: 404 });
    return NextResponse.json({ ok: true, publicHistory: result.publicHistory });
}
