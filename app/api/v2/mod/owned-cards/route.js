import { NextResponse } from 'next/server';
import { getLinkByUuid, verifyModToken } from '../../../../../lib/sts-builds';
import { sanctionBlockForId } from '../../../../../lib/moderation';
import { bodyTooLarge, tooLargeJson } from '../../../../../lib/request-guards';
import { replaceOwnedCardIds } from '../../../../../lib/card-collection';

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

export async function POST(request) {
    if (bodyTooLarge(request, 256 * 1024)) return tooLargeJson();

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
    }

    const auth = authenticate(request, body);
    if (auth.error) return auth.error;

    const cardIds = Array.isArray(body.cardIds) ? body.cardIds : Array.isArray(body.ownedCardIds) ? body.ownedCardIds : null;
    if (!cardIds) {
        return NextResponse.json({ error: 'Missing cardIds.' }, { status: 400 });
    }
    const ownedCardIds = replaceOwnedCardIds(auth.link.discord_id, cardIds);
    if (!ownedCardIds) {
        return NextResponse.json({ error: 'Invalid cardIds.' }, { status: 400 });
    }
    return NextResponse.json({ ok: true, count: ownedCardIds.length, ownedCardIds });
}
