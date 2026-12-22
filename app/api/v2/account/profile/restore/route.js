import { NextResponse } from 'next/server';
import { getDiscordUser } from '../../../../../../lib/session';
import { isModerator, sanctionBlock } from '../../../../../../lib/moderation';
import { limitRequest } from '../../../../../../lib/rate-limit';
import { getOwnProfileData, restoreProfile } from '../../../../../../lib/profiles';

export const dynamic = 'force-dynamic';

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
    const result = restoreProfile(user.id);
    if (result.error === 'name_taken') {
        return NextResponse.json({ error: 'name_taken' }, { status: 409 });
    }
    if (result.error) {
        return NextResponse.json({ error: result.error }, { status: 404 });
    }
    return NextResponse.json({
        ...getOwnProfileData(user.id, { allowShortName: isModerator(user.id) }),
        ok: true,
        profile: result.profile,
    });
}
