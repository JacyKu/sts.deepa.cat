import { NextResponse } from 'next/server';
import { bumpUserSessionVersion } from '../../../../../lib/account-controls';
import { destroySession, getDiscordUser } from '../../../../../lib/session';
import { limitRequest } from '../../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

// Sign out of every browser session for this account, including this one.
export async function POST(request) {
    const user = await getDiscordUser();
    if (!user) {
        return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    }
    const limited = limitRequest({
        request,
        user,
        bucket: 'account-sessions',
        limit: 10,
        windowMs: 60 * 60 * 1000,
        hint: 'Too many sign-out attempts. Try again later.',
    });
    if (limited) return limited;
    bumpUserSessionVersion(user.id);
    await destroySession();
    return NextResponse.json({ ok: true });
}
