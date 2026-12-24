import { NextResponse } from 'next/server';
import { restoreUserAccount } from '../../../../../lib/account-controls';
import { getAccountRecoveryUser, getSession } from '../../../../../lib/session';
import { limitRequest } from '../../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(request) {
    const recovery = await getAccountRecoveryUser();
    if (!recovery) {
        return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    }
    const limited = limitRequest({
        request,
        user: recovery,
        bucket: 'account-restore',
        limit: 10,
        windowMs: 60 * 60 * 1000,
        hint: 'Too many restore attempts. Try again later.',
    });
    if (limited) return limited;
    const result = restoreUserAccount(recovery.id);
    if (result.error) {
        const status = result.error === 'expired' ? 410 : result.error === 'not_deleted' ? 404 : 400;
        return NextResponse.json({ error: result.error }, { status });
    }
    const session = await getSession();
    session.accountDeleted = false;
    session.sessionVersion = result.sessionVersion;
    await session.save();
    return NextResponse.json({ ok: true });
}
