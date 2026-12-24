import { NextResponse } from 'next/server';
import {
    canonicalDeckState,
    countRecentDecks,
    findDeckByState,
    getDeck,
    saveDeck,
    setDeckPublic,
    uniqueDeckName,
} from '../../../../lib/sts-decks';
import { hasBadWords } from '../../../../lib/public-builds';
import { preferredAuthorAvatar, getCardAuthorName } from '../../../../lib/sts-builds';
import { getAnonymousPreference, getDiscordUser } from '../../../../lib/session';
import { sanctionBlock } from '../../../../lib/moderation';
import { bodyTooLarge, tooLargeJson } from '../../../../lib/request-guards';
import {
    consumeRateLimit,
    dayWindowMs,
    getClientIp,
    rateLimitResponse,
    readRateLimits,
} from '../../../../lib/rate-limit';

export async function POST(request) {
    if (bodyTooLarge(request)) return tooLargeJson();
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
        return NextResponse.json({ error: 'invalid deck' }, { status: 400 });
    }
    const stateInput = body.state ?? body;
    const canonical = canonicalDeckState(stateInput);
    if (!canonical) {
        return NextResponse.json({ error: 'invalid deck' }, { status: 400 });
    }
    const user = await getDiscordUser();
    const blocked = sanctionBlock(user);
    if (blocked) return blocked;

    const ownerId = user ? user.id : null;
    const copy = Boolean(body.copy);
    const existingId = ownerId && !copy ? findDeckByState(ownerId, canonical) : null;
    const requestedName = typeof body.name === 'string' ? body.name.trim() : '';
    if (requestedName && hasBadWords(requestedName)) {
        return NextResponse.json({ error: 'profanity' }, { status: 400 });
    }
    const deckName = body.name ? uniqueDeckName(ownerId, body.name, existingId) : null;

    if (!existingId) {
        const limits = readRateLimits();
        if (user) {
            if (limits.decksPerDay > 0 && countRecentDecks(user.id) >= limits.decksPerDay) {
                return rateLimitResponse({ hint: 'Daily deck limit reached. Try again tomorrow.' });
            }
        } else {
            const quota = consumeRateLimit(
                `anon-deck:${getClientIp(request)}`,
                limits.anonymousDecksPerDay,
                dayWindowMs()
            );
            if (!quota.allowed) {
                return rateLimitResponse({
                    resetAt: quota.resetAt,
                    hint: 'Daily deck limit reached. Try again tomorrow.',
                });
            }
        }
    }

    const result = saveDeck({
        state: stateInput,
        userId: ownerId,
        name: deckName,
        getCreatorToken: (id) => request.cookies.get(`sts-deck-owner-${id}`)?.value || null,
        forceNew: copy,
    });
    if (!result) {
        return NextResponse.json({ error: 'invalid deck' }, { status: 400 });
    }
    if (user && body.publicise) {
        const anonymous = body.anonymous !== undefined ? Boolean(body.anonymous) : await getAnonymousPreference();
        setDeckPublic(result.id, user.id, null, {
            isPublic: true,
            anonymous,
            authorName: getCardAuthorName(user.id, user.globalName || user.username),
            authorAvatar: preferredAuthorAvatar(user.id, user.avatar),
        });
    }
    const savedRow = getDeck(result.id);
    const response = NextResponse.json({
        id: result.id,
        isNew: result.isNew,
        savedToAccount: Boolean(user),
        name: deckName,
        version: savedRow ? savedRow.revision || 1 : null,
        isPublic: savedRow ? savedRow.is_public === 1 : false,
        anonymous: savedRow ? savedRow.anonymous === 1 : false,
        url: `/d/${result.id}`,
    });
    if (result.creatorToken) {
        const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
        const secure = forwardedProto ? forwardedProto === 'https' : new URL(request.url).protocol === 'https:';
        response.cookies.set(`sts-deck-owner-${result.id}`, result.creatorToken, {
            httpOnly: true,
            sameSite: 'lax',
            secure,
            path: '/',
            maxAge: 60 * 60 * 24 * 365,
        });
    }
    return response;
}
