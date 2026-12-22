import { NextResponse } from 'next/server';
import {
    getBuild,
    getBuildRevision,
    restoreBuildRevision,
    uniqueBuildName,
    mergeReferencedCustomItems,
    isDuplicateNameError,
} from '../../../../../../../../lib/sts-builds';
import { computeBuildSummary, hasBadWords, hasProfanity } from '../../../../../../../../lib/public-builds';
import { getDiscordUser } from '../../../../../../../../lib/session';
import { sanctionBlock } from '../../../../../../../../lib/moderation';
import { getBuildTokenVersion, getBuildItemHashes } from '../../../../../../../_src/utils/builder/buildUrlCodec';
import { sanitizeBuildTokenForStorage } from '../../../../../../../_src/utils/builder/buildTokenGuard';
import { getItemData, getSkillsData } from '../../../../../../../_src/utils/itemsData';
import { warmEmbedImage } from '../../../../../../../../lib/embed-warm';

export const dynamic = 'force-dynamic';

// POST /api/v2/builds/[id]/revisions/[revision]/restore
// Copies an older snapshot back into the live row as a brand-new revision.
// Existing revisions stay available, so a restore can itself be undone.
export async function POST(request, { params }) {
    const p = await params;
    const user = await getDiscordUser();
    const blocked = sanctionBlock(user);
    if (blocked) return blocked;

    const revision = Number(p.revision);
    if (!Number.isInteger(revision) || revision < 1) {
        return NextResponse.json({ error: 'invalid revision' }, { status: 400 });
    }
    const row = getBuild(p.id);
    if (!row) {
        return NextResponse.json({ error: 'build not found' }, { status: 404 });
    }
    const creatorToken = request.cookies.get(`sts-build-owner-${p.id}`)?.value || null;
    const isOwner = Boolean(user && row.user_id && row.user_id === user.id);
    const isCreator = Boolean(!row.user_id && creatorToken && creatorToken === row.creator_token);
    if (!isOwner && !isCreator) {
        return NextResponse.json({ error: 'build not found or not yours' }, { status: 403 });
    }
    if (revision === (Number(row.revision) || 1)) {
        return NextResponse.json({ error: 'already current' }, { status: 400 });
    }
    const snapshot = getBuildRevision(row.id, revision);
    if (!snapshot) {
        return NextResponse.json({ error: 'revision not found' }, { status: 404 });
    }

    const [itemData, skillsData] = await Promise.all([getItemData(), getSkillsData()]);
    const summaryData = mergeReferencedCustomItems(
        itemData,
        user ? user.id : null,
        user ? getBuildItemHashes(snapshot.token) : null
    );
    const sanitized = sanitizeBuildTokenForStorage(snapshot.token, summaryData, skillsData);
    if (!sanitized.ok) {
        return NextResponse.json({ error: 'invalid build' }, { status: 400 });
    }
    const storedToken = sanitized.token;
    let restoredName = snapshot.name || null;
    if (restoredName && hasBadWords(restoredName)) {
        return NextResponse.json({ error: 'profanity' }, { status: 400 });
    }
    if (user && restoredName) {
        restoredName = uniqueBuildName(user.id, restoredName, row.id);
    }
    if (
        row.is_public === 1 &&
        hasProfanity({
            name: restoredName,
            notes: snapshot.notes,
            token: storedToken,
            itemData: summaryData,
        })
    ) {
        return NextResponse.json({ error: 'profanity' }, { status: 400 });
    }
    const summary = computeBuildSummary(storedToken, summaryData, skillsData);
    const baseState = snapshot.parsedState && typeof snapshot.parsedState === 'object' ? snapshot.parsedState : {};
    const state = { ...baseState, token: storedToken };

    let restored;
    try {
        restored = restoreBuildRevision(row.id, {
            userId: user ? user.id : null,
            creatorToken,
            revision,
            state,
            token: storedToken,
            name: restoredName,
            notes: snapshot.notes ?? null,
            summary,
        });
    } catch (error) {
        if (isDuplicateNameError(error)) {
            return NextResponse.json({ error: 'duplicate' }, { status: 409 });
        }
        throw error;
    }
    if (!restored) {
        return NextResponse.json({ error: 'build not found or not yours' }, { status: 404 });
    }
    warmEmbedImage(row.id, restored.revision);
    const tokenVersion = getBuildTokenVersion(restored.token);
    const url = tokenVersion
        ? `/b/v${tokenVersion}/${row.id}?v=${restored.revision}`
        : `/b/${row.id}?v=${restored.revision}`;
    return NextResponse.json({
        ok: true,
        version: restored.revision,
        name: restored.name,
        url,
    });
}
