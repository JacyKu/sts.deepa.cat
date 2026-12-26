import { NextResponse } from 'next/server';
import {
    getBuild,
    listBuildRevisions,
    setBuildRevisionHistoryPublic,
} from '../../../../../../lib/sts-builds';
import { getDiscordUser } from '../../../../../../lib/session';
import { sanctionBlock } from '../../../../../../lib/moderation';
import { bodyTooLarge, tooLargeJson } from '../../../../../../lib/request-guards';

export const dynamic = 'force-dynamic';

function canManageBuild(row, user, creatorToken) {
    const isOwner = Boolean(user && row.user_id && row.user_id === user.id);
    const isCreator = Boolean(!row.user_id && creatorToken && creatorToken === row.creator_token);
    return isOwner || isCreator;
}

// GET /api/v2/builds/[id]/revisions -> { currentRevision, publicHistory, canManage, revisions }
// Owners (and anonymous-build creators) can always browse their history. Other
// visitors can browse it only when the owner has made the history public.
export async function GET(request, { params }) {
    const p = await params;
    const row = getBuild(p.id);
    if (!row) {
        return NextResponse.json({ error: 'build not found' }, { status: 404 });
    }
    const user = await getDiscordUser();
    const creatorToken = request.cookies.get(`sts-build-owner-${p.id}`)?.value || null;
    const canManage = canManageBuild(row, user, creatorToken);
    const publicHistory = row.revision_history_public === 1;
    if (!canManage && !publicHistory) {
        return NextResponse.json({ error: 'build not found or not yours' }, { status: 403 });
    }
    const revisions = listBuildRevisions(row.id).map((entry) => ({
        revision: Number(entry.revision),
        name: entry.name || null,
        notes: entry.notes || null,
        createdAt: entry.created_at,
    }));
    return NextResponse.json({
        currentRevision: Number(row.revision) || 1,
        publicHistory,
        canManage,
        revisions,
    });
}

// PATCH /api/v2/builds/[id]/revisions { public: boolean }
// Owner/creator only: controls whether the history is visible to other users.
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
    const row = getBuild(p.id);
    if (!row) {
        return NextResponse.json({ error: 'build not found' }, { status: 404 });
    }
    const creatorToken = request.cookies.get(`sts-build-owner-${p.id}`)?.value || null;
    if (!canManageBuild(row, user, creatorToken)) {
        return NextResponse.json({ error: 'build not found or not yours' }, { status: 403 });
    }
    const result = setBuildRevisionHistoryPublic(row.id, {
        userId: user ? user.id : null,
        creatorToken,
        enabled: body.public,
    });
    if (!result) {
        return NextResponse.json({ error: 'build not found or not yours' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, publicHistory: result.publicHistory });
}
