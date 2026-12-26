import { NextResponse } from 'next/server';
import { getDeck, getDeckRevision, restoreDeckRevision, uniqueDeckName } from '../../../../../../../../lib/sts-decks';
import { hasBadWords } from '../../../../../../../../lib/public-builds';
import { getDiscordUser } from '../../../../../../../../lib/session';
import { sanctionBlock } from '../../../../../../../../lib/moderation';

export const dynamic = 'force-dynamic';

export async function POST(request, { params }) {
    const p = await params;
    const user = await getDiscordUser();
    const blocked = sanctionBlock(user);
    if (blocked) return blocked;
    const revision = Number(p.revision);
    if (!Number.isInteger(revision) || revision < 1) {
        return NextResponse.json({ error: 'invalid revision' }, { status: 400 });
    }
    const row = getDeck(p.id);
    if (!row) return NextResponse.json({ error: 'deck not found' }, { status: 404 });
    const creatorToken = request.cookies.get(`sts-deck-owner-${row.id}`)?.value || null;
    const isOwner = Boolean(user && row.user_id && row.user_id === user.id);
    const isCreator = Boolean(!row.user_id && creatorToken && creatorToken === row.creator_token);
    if (!isOwner && !isCreator) {
        return NextResponse.json({ error: 'deck not found or not yours' }, { status: 403 });
    }
    if (revision === (Number(row.revision) || 1)) {
        return NextResponse.json({ error: 'already current' }, { status: 400 });
    }
    const snapshot = getDeckRevision(row.id, revision);
    if (!snapshot) return NextResponse.json({ error: 'revision not found' }, { status: 404 });
    let restoredName = snapshot.name || null;
    if (restoredName && hasBadWords(restoredName)) {
        return NextResponse.json({ error: 'profanity' }, { status: 400 });
    }
    if (user && restoredName) {
        restoredName = uniqueDeckName(user.id, restoredName, row.id);
    }
    const restored = restoreDeckRevision(row.id, {
        userId: user ? user.id : null,
        creatorToken,
        revision,
        name: restoredName,
    });
    if (!restored) {
        return NextResponse.json({ error: 'deck not found or not yours' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, version: restored.revision, name: restored.name, url: restored.url });
}
