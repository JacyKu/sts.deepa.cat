import { NextResponse } from 'next/server';
import { getLinkByUuid, verifyModToken } from '../../../../../lib/sts-builds';
import { sanctionBlockForId } from '../../../../../lib/moderation';
import { bodyTooLarge, tooLargeJson } from '../../../../../lib/request-guards';
import { hasBadWords } from '../../../../../lib/public-builds';
import { rateLimitResponse, readRateLimits } from '../../../../../lib/rate-limit';
import {
    DECK_NAME_MAX,
    canonicalDeckState,
    countRecentDecks,
    findDeckByState,
    getDeck,
    saveDeck,
    uniqueDeckName,
} from '../../../../../lib/sts-decks';

export const dynamic = 'force-dynamic';

function readCredentials(request, body) {
    const uuid = (request.headers.get('x-sts-uuid') || (typeof body?.uuid === 'string' ? body.uuid : '')).trim();
    const deviceToken =
        request.headers.get('x-sts-device-token') || (typeof body?.deviceToken === 'string' ? body.deviceToken : '');
    return { uuid, deviceToken };
}

function authenticate(request, body) {
    const { uuid, deviceToken } = readCredentials(request, body);
    if (!uuid) {
        return { error: NextResponse.json({ error: 'not linked', hint: 'Run /sts link in Minecraft.' }, { status: 401 }) };
    }
    const link = getLinkByUuid(uuid);
    if (!link) {
        return {
            error: NextResponse.json(
                { error: 'not linked', hint: 'Run /sts link in Minecraft to link your account.' },
                { status: 401 },
            ),
        };
    }
    if (!verifyModToken(uuid, deviceToken)) {
        return {
            error: NextResponse.json(
                { error: 'invalid device token', hint: 'Run /sts link in Minecraft to re-link your account.' },
                { status: 401 },
            ),
        };
    }
    const blocked = sanctionBlockForId(link.discord_id);
    if (blocked) return { error: blocked };
    return { link };
}

function cleanDeckName(value) {
    const text = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
    return (text || 'In-game Deck').slice(0, DECK_NAME_MAX);
}

export async function POST(request) {
    if (bodyTooLarge(request, 256 * 1024)) return tooLargeJson();

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
    }

    const auth = authenticate(request, body);
    if (auth.error) return auth.error;

    if (!body.deck || typeof body.deck !== 'object' || Array.isArray(body.deck)) {
        return NextResponse.json({ error: 'Missing deck.' }, { status: 400 });
    }

    const stateInput = {
        deck: body.deck,
        standardRules: body.standardRules !== false,
    };
    const canonical = canonicalDeckState(stateInput);
    if (!canonical) {
        return NextResponse.json({ error: 'Invalid deck.' }, { status: 400 });
    }
    const parsed = JSON.parse(canonical);
    const cardCount = Object.values(parsed.deck || {}).reduce((sum, copies) => sum + (Number(copies) || 0), 0);
    if (cardCount <= 0) {
        return NextResponse.json({ error: 'Deck is empty.' }, { status: 400 });
    }

    const baseName = cleanDeckName(body.name);
    if (hasBadWords(baseName)) {
        return NextResponse.json({ error: 'profanity' }, { status: 400 });
    }

    const ownerId = auth.link.discord_id;
    const existingId = findDeckByState(ownerId, canonical);
    if (!existingId) {
        const limits = readRateLimits();
        if (limits.decksPerDay > 0 && countRecentDecks(ownerId) >= limits.decksPerDay) {
            return rateLimitResponse({ hint: 'Daily deck limit reached. Try again tomorrow.' });
        }
    }

    const deckName = uniqueDeckName(ownerId, baseName, existingId);
    const result = saveDeck({ state: stateInput, userId: ownerId, name: deckName });
    if (!result) {
        return NextResponse.json({ error: 'Invalid deck.' }, { status: 400 });
    }
    const savedRow = getDeck(result.id);
    return NextResponse.json({
        ok: true,
        linked: true,
        deck: {
            id: result.id,
            name: savedRow?.name || deckName,
            url: `/d/${result.id}`,
            isNew: result.isNew,
            cardCount,
        },
    });
}
