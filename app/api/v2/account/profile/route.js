import { NextResponse } from 'next/server';
import { getDiscordUser } from '../../../../../lib/session';
import { sanctionBlock } from '../../../../../lib/moderation';
import { limitRequest } from '../../../../../lib/rate-limit';
import { createProfile, deleteProfile, getOwnProfileData, updateProfile } from '../../../../../lib/profiles';

export const dynamic = 'force-dynamic';

const ERROR_STATUS = {
    invalid_name: 400,
    invalid_featured_build: 400,
    name_taken: 409,
    already_exists: 409,
    not_found: 404,
};

function profileError(error) {
    return NextResponse.json({ error }, { status: ERROR_STATUS[error] || 400 });
}

export async function GET() {
    const user = await getDiscordUser();
    if (!user) return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    return NextResponse.json(getOwnProfileData(user.id));
}

export async function POST(request) {
    const user = await getDiscordUser();
    if (!user) return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    const blocked = sanctionBlock(user);
    if (blocked) return blocked;
    const limited = limitRequest({
        request,
        user,
        bucket: 'profile-write',
        limit: 30,
        windowMs: 60 * 60 * 1000,
        hint: 'Too many profile changes. Try again later.',
    });
    if (limited) return limited;
    const body = await request.json().catch(() => null);
    const result = createProfile(user.id, body && body.name);
    if (result.error) return profileError(result.error);
    return NextResponse.json({ ...getOwnProfileData(user.id), profile: result.profile });
}

export async function PATCH(request) {
    const user = await getDiscordUser();
    if (!user) return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    const blocked = sanctionBlock(user);
    if (blocked) return blocked;
    const limited = limitRequest({
        request,
        user,
        bucket: 'profile-write',
        limit: 30,
        windowMs: 60 * 60 * 1000,
        hint: 'Too many profile changes. Try again later.',
    });
    if (limited) return limited;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
        return NextResponse.json({ error: 'invalid body' }, { status: 400 });
    }
    const result = updateProfile(user.id, body);
    if (result.error) return profileError(result.error);
    return NextResponse.json({ ...getOwnProfileData(user.id), profile: result.profile });
}

export async function DELETE(request) {
    const user = await getDiscordUser();
    if (!user) return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    const blocked = sanctionBlock(user);
    if (blocked) return blocked;
    const limited = limitRequest({
        request,
        user,
        bucket: 'profile-write',
        limit: 30,
        windowMs: 60 * 60 * 1000,
        hint: 'Too many profile changes. Try again later.',
    });
    if (limited) return limited;
    const result = deleteProfile(user.id);
    if (result.error) return profileError(result.error);
    return NextResponse.json({ ...getOwnProfileData(user.id), ok: true });
}
