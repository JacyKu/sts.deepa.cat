import { NextResponse } from 'next/server';
import { getDiscordUser } from '../../../../../../lib/session';
import { sanctionBlock } from '../../../../../../lib/moderation';
import { limitRequest } from '../../../../../../lib/rate-limit';
import {
    MAX_PLAYER_CLAIMS,
    claimProfilePlayerName,
    getProfileByUserId,
    listProfilePlayerClaims,
    unclaimProfilePlayerName,
} from '../../../../../../lib/profiles';
import { bodyTooLarge, tooLargeJson } from '../../../../../../lib/request-guards';

export const dynamic = 'force-dynamic';

const ERROR_STATUS = {
    invalid_name: 400,
    profile_required: 403,
    player_claimed: 409,
    claim_limit: 400,
};

function claimError(result) {
    return NextResponse.json(
        { error: result.error, ...(result.limit ? { limit: result.limit } : {}) },
        { status: ERROR_STATUS[result.error] || 400 }
    );
}

function sessionClaims(user) {
    if (!user) return { authenticated: false, hasProfile: false, claims: [] };
    const profile = getProfileByUserId(user.id);
    if (!profile) return { authenticated: true, hasProfile: false, claims: [] };
    return {
        authenticated: true,
        hasProfile: true,
        profileName: profile.name,
        limit: MAX_PLAYER_CLAIMS,
        claims: listProfilePlayerClaims(profile.id),
    };
}

export async function GET() {
    const user = await getDiscordUser();
    return NextResponse.json(sessionClaims(user));
}

export async function POST(request) {
    const user = await getDiscordUser();
    if (!user) return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    const blocked = sanctionBlock(user);
    if (blocked) return blocked;
    const limited = limitRequest({
        request,
        user,
        bucket: 'player-claim',
        limit: 30,
        windowMs: 60 * 60 * 1000,
        hint: 'Too many player name changes. Try again later.',
    });
    if (limited) return limited;
    if (bodyTooLarge(request)) return tooLargeJson();
    const body = await request.json().catch(() => null);
    const result = claimProfilePlayerName(user.id, body && body.name);
    if (result.error) return claimError(result);
    return NextResponse.json({ ok: true, ...sessionClaims(user), claims: result.claims || [] });
}

export async function DELETE(request) {
    const user = await getDiscordUser();
    if (!user) return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    const blocked = sanctionBlock(user);
    if (blocked) return blocked;
    const limited = limitRequest({
        request,
        user,
        bucket: 'player-claim',
        limit: 30,
        windowMs: 60 * 60 * 1000,
        hint: 'Too many player name changes. Try again later.',
    });
    if (limited) return limited;
    const { searchParams } = new URL(request.url);
    const result = unclaimProfilePlayerName(user.id, searchParams.get('name'));
    if (result.error) return claimError(result);
    return NextResponse.json({ ok: true, ...sessionClaims(user), claims: result.claims || [] });
}
