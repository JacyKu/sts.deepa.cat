import { NextResponse } from 'next/server';
import { buildAccountExport } from '../../../../../lib/account-controls';
import { getDiscordUser } from '../../../../../lib/session';
import { limitRequest } from '../../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

// Download all data tied to the signed-in account as a JSON document.
export async function GET(request) {
    const user = await getDiscordUser();
    if (!user) {
        return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    }
    const limited = limitRequest({
        request,
        user,
        bucket: 'account-export',
        limit: 5,
        windowMs: 60 * 60 * 1000,
        hint: 'Too many exports. Try again later.',
    });
    if (limited) return limited;
    const data = buildAccountExport(user.id);
    if (!data) {
        return NextResponse.json({ error: 'not found' }, { status: 404 });
    }
    const date = new Date().toISOString().slice(0, 10);
    const filename = `sts-account-data-${date}.json`;
    return new NextResponse(JSON.stringify(data, null, 2), {
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': `attachment; filename="${filename}"`,
            'Cache-Control': 'private, no-store',
        },
    });
}
