import { NextResponse } from 'next/server';
import { softDeleteUserAccount } from '../../../../../lib/account-controls';
import { getDiscordUser, destroySession } from '../../../../../lib/session';
import { limitRequest } from '../../../../../lib/rate-limit';

// Soft-deletes the signed-in account: it is hidden and signed out everywhere,
// but kept for 30 days so logging in again can restore it. After that window
// the purge scheduler permanently removes the account and its data.
export async function POST(request) {
    const user = await getDiscordUser();
    if (!user) {
        return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    }
    const limited = limitRequest({
        request,
        user,
        bucket: 'account-delete',
        limit: 3,
        windowMs: 60 * 60 * 1000,
        hint: 'Too many deletion attempts.',
    });
    if (limited) return limited;
    const result = softDeleteUserAccount(user.id);
    if (result.error) return NextResponse.json({ error: result.error }, { status: 500 });
    await destroySession();
    return NextResponse.json({
        ok: true,
        restoreDays: result.restoreDays,
        restoreUntil: result.restoreUntil,
    });
}
