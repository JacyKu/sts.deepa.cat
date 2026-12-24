import { NextResponse } from 'next/server';
import {
    canonicalDeckState,
    deleteDeck,
    getDeck,
    getDeckRevision,
    setDeckPublic,
    uniqueDeckName,
    updateDeckName,
    updateDeckState,
} from '../../../../../lib/sts-decks';
import { hasBadWords } from '../../../../../lib/public-builds';
import { preferredAuthorAvatar, getCardAuthorName } from '../../../../../lib/sts-builds';
import { getAnonymousPreference, getDiscordUser } from '../../../../../lib/session';
import { sanctionBlock } from '../../../../../lib/moderation';
import { bodyTooLarge, tooLargeJson } from '../../../../../lib/request-guards';

function getCreatorToken(request, id) {
    return request.cookies.get(`sts-deck-owner-${id}`)?.value || null;
}

export async function GET(request, { params }) {
    const p = await params;
    const row = getDeck(p.id, { includeDeleted: true });
    if (!row) {
        return NextResponse.json({ error: 'deck not found' }, { status: 404 });
    }
    const user = await getDiscordUser();
    const creatorToken = getCreatorToken(request, p.id);
    const isOwner = Boolean(user && row.user_id && user.id === row.user_id);
    const isCreator = Boolean(!row.user_id && creatorToken && row.creator_token && creatorToken === row.creator_token);
    const canManageRevisions = !row.deleted_at && (isOwner || isCreator);
    const url = new URL(request.url);
    const requested = url.searchParams.get('v') ? Number(url.searchParams.get('v')) : null;
    let state = row.parsedState;
    let name = row.name || '';
    let revision = row.revision || 1;
    const currentRevision = row.revision || 1;
    if (requested && Number.isInteger(requested) && requested !== currentRevision) {
        const snapshot = getDeckRevision(row.id, requested);
        if (!snapshot) {
            return NextResponse.json({ error: 'deck revision not found' }, { status: 404 });
        }
        state = snapshot.parsedState;
        name = snapshot.name || '';
        revision = snapshot.revision;
    }
    return NextResponse.json({
        id: row.id,
        name,
        state,
        revision,
        currentRevision,
        canEdit: !row.deleted_at && (isOwner || isCreator) && revision === currentRevision,
        savedToAccount: Boolean(row.user_id),
        deleted: Boolean(row.deleted_at),
        isPublic: row.is_public === 1,
        anonymous: row.anonymous === 1,
        canManageRevisions,
        revisionHistoryPublic: row.revision_history_public === 1,
        url: `/d/${row.id}`,
    });
}

export async function PATCH(request, { params }) {
    const p = await params;
    const user = await getDiscordUser();
    const blocked = sanctionBlock(user);
    if (blocked) return blocked;
    if (bodyTooLarge(request)) return tooLargeJson();
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
        return NextResponse.json({ error: 'invalid request' }, { status: 400 });
    }
    const creatorToken = getCreatorToken(request, p.id);

    if (body.state !== undefined) {
        if (!canonicalDeckState(body.state)) {
            return NextResponse.json({ error: 'invalid deck' }, { status: 400 });
        }
        const update = { state: body.state };
        if (body.name !== undefined) {
            if (body.name === null) {
                update.name = null;
            } else {
                const name = typeof body.name === 'string' ? body.name.trim() : '';
                if (!name) return NextResponse.json({ error: 'invalid name' }, { status: 400 });
                if (hasBadWords(name)) return NextResponse.json({ error: 'profanity' }, { status: 400 });
                update.name = name;
            }
        }
        const row = getDeck(p.id);
        if (row && user) {
            const wanted = update.name !== undefined ? update.name : row.name;
            if (wanted) update.name = uniqueDeckName(user.id, wanted, p.id);
        }
        if (!updateDeckState(p.id, user ? user.id : null, creatorToken, update)) {
            return NextResponse.json({ error: 'deck not found or not yours' }, { status: 403 });
        }
        if (body.publicise !== undefined && user) {
            const anonymous = body.anonymous !== undefined ? Boolean(body.anonymous) : await getAnonymousPreference();
            setDeckPublic(p.id, user.id, creatorToken, {
                isPublic: Boolean(body.publicise),
                anonymous,
                authorName: getCardAuthorName(user.id, user.globalName || user.username),
                authorAvatar: preferredAuthorAvatar(user.id, user.avatar),
            });
        }
        const savedRow = getDeck(p.id);
        return NextResponse.json({
            ok: true,
            savedToAccount: Boolean(user),
            name: update.name !== undefined ? update.name : savedRow?.name || null,
            version: savedRow ? savedRow.revision || 1 : null,
            isPublic: savedRow ? savedRow.is_public === 1 : false,
            anonymous: savedRow ? savedRow.anonymous === 1 : false,
        });
    }

    // Publicise / unpublish (and switch anonymity) without changing the deck
    // content. Used by the deck builder's Publicise control.
    if (body.publicise !== undefined) {
        if (!user) {
            return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
        }
        const row = getDeck(p.id);
        if (!row) {
            return NextResponse.json({ error: 'deck not found' }, { status: 404 });
        }
        const isPublic = Boolean(body.publicise);
        if (isPublic && row.name && hasBadWords(row.name)) {
            return NextResponse.json({ error: 'profanity' }, { status: 400 });
        }
        const anonymous = body.anonymous !== undefined ? Boolean(body.anonymous) : await getAnonymousPreference();
        const updated = setDeckPublic(p.id, user.id, creatorToken, {
            isPublic,
            anonymous,
            authorName: getCardAuthorName(user.id, user.globalName || user.username),
            authorAvatar: preferredAuthorAvatar(user.id, user.avatar),
        });
        if (!updated) {
            return NextResponse.json({ error: 'deck not found or not yours' }, { status: 403 });
        }
        const savedRow = getDeck(p.id);
        return NextResponse.json({
            ok: true,
            isPublic: savedRow ? savedRow.is_public === 1 : isPublic,
            anonymous: savedRow ? savedRow.anonymous === 1 : anonymous,
            version: savedRow ? savedRow.revision || 1 : null,
        });
    }

    if (!user) {
        return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    }
    if (body.name === undefined) {
        return NextResponse.json({ error: 'invalid name' }, { status: 400 });
    }
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) return NextResponse.json({ error: 'invalid name' }, { status: 400 });
    if (hasBadWords(name)) return NextResponse.json({ error: 'profanity' }, { status: 400 });
    const uniqueName = uniqueDeckName(user.id, name, p.id);
    if (!updateDeckName(p.id, user.id, uniqueName)) {
        return NextResponse.json({ error: 'deck not found or not yours' }, { status: 404 });
    }
    const savedRow = getDeck(p.id);
    return NextResponse.json({
        ok: true,
        savedToAccount: true,
        name: uniqueName,
        version: savedRow ? savedRow.revision || 1 : null,
    });
}

export async function DELETE(request, { params }) {
    const p = await params;
    const user = await getDiscordUser();
    if (!user) {
        return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    }
    const blocked = sanctionBlock(user);
    if (blocked) return blocked;
    if (!deleteDeck(p.id, user.id)) {
        return NextResponse.json({ error: 'deck not found or not yours' }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
}
