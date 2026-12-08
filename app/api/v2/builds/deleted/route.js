import { NextResponse } from 'next/server';
import { BUILD_RESTORE_DAYS, listDeletedBuilds, purgeExpiredDeletedBuilds } from '../../../../../lib/sts-builds';
import { getDiscordUser } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

// The signed-in account's own recently deleted builds. Anything older than the
// restore window is purged first so the list is always accurate.
export async function GET() {
    const user = await getDiscordUser();
    if (!user) {
        return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    }
    try {
        purgeExpiredDeletedBuilds();
    } catch (error) {
        console.error('[sts-builds] could not purge deleted builds:', error.message);
    }
    const builds = listDeletedBuilds(user.id).map((b) => ({
        id: b.id,
        name: b.name || null,
        class: b.class_name || null,
        spec: b.spec || null,
        region: b.region || null,
        power: b.power || 0,
        deletedAt: b.deleted_at,
        restoreUntil: b.restore_until,
    }));
    return NextResponse.json({ builds, restoreDays: BUILD_RESTORE_DAYS });
}
