import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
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
import { sanctionBlock, sanctionBlockForId } from '../../../../lib/moderation';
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
    const bot = botRequestAuth(request);
    if (bot.error) return bot.error;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
        return NextResponse.json({ error: 'invalid deck' }, { status: 400 });
    }
    const stateInput = body.state ?? body;
    const canonical = canonicalDeckState(stateInput);
    if (!canonical) {
        return NextResponse.json({ error: 'invalid deck' }, { status: 400 });
    }

    let user = null;
    let ownerId = null;
    if (bot.isBot) {
        const discordId = body.discord_id == null ? '' : String(body.discord_id);
        if (!/^[0-9]+$/.test(discordId)) {
            return NextResponse.json({ error: 'invalid discord_id' }, { status: 400 });
        }
        const blocked = sanctionBlockForId(discordId);
        if (blocked) return blocked;
        ownerId = discordId;
    } else {
        user = await getDiscordUser();
        const blocked = sanctionBlock(user);
        if (blocked) return blocked;
        ownerId = user ? user.id : null;
    }

    const copy = Boolean(body.copy);
    const existingId = ownerId && !copy ? findDeckByState(ownerId, canonical) : null;
    const requestedName = typeof body.name === 'string' ? body.name.trim() : '';
    if (requestedName && hasBadWords(requestedName)) {
        return NextResponse.json({ error: 'profanity' }, { status: 400 });
    }
    const deckName = body.name ? uniqueDeckName(ownerId, body.name, existingId) : null;

    if (!existingId) {
        const limits = readRateLimits();
        if (ownerId) {
            if (limits.decksPerDay > 0 && countRecentDecks(ownerId) >= limits.decksPerDay) {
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
        savedToAccount: bot.isBot ? true : Boolean(user),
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

// The bot authenticates with the shared key (same value as its STS_BOT_API_KEY)
// when saving a deck on a Discord user's behalf. Requests without an
// Authorization header keep the existing session/anonymous behavior.
function botRequestAuth(request) {
    const header = request.headers.get('authorization');
    if (!header) return { isBot: false, error: null };
    const expected = process.env.STS_BOT_API_KEY;
    if (!expected) {
        return {
            isBot: false,
            error: NextResponse.json({ error: 'not configured' }, { status: 503 }),
        };
    }
    const auth = header.replace(/^Bearer\s+/i, '');
    if (!auth || !timingSafeEqualStr(auth, expected)) {
        return {
            isBot: false,
            error: NextResponse.json({ error: 'unauthorized' }, { status: 401 }),
        };
    }
    return { isBot: true, error: null };
}

function timingSafeEqualStr(a, b) {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
}
