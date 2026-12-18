import { NextResponse } from 'next/server';
import {
    CUSTOM_ITEM_RESTORE_DAYS,
    listDeletedCustomItems,
    purgeExpiredDeletedCustomItems,
} from '../../../../../lib/sts-builds';
import { getDiscordUser } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

// The signed-in account's own recently deleted custom items. Anything older
// than the restore window is purged first so the list is always accurate.
export async function GET() {
    const user = await getDiscordUser();
    if (!user) {
        return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    }
    try {
        purgeExpiredDeletedCustomItems();
    } catch (error) {
        console.error('[sts-builds] could not purge deleted custom items:', error.message);
    }
    const items = listDeletedCustomItems(user.id).map((row) => ({
        id: row.id,
        name: row.name || null,
        type: row.type || null,
        baseItem: row.base_item || null,
        createdAt: row.created_at,
        deletedAt: row.deleted_at,
        restoreUntil: row.restore_until,
    }));
    return NextResponse.json({ items, restoreDays: CUSTOM_ITEM_RESTORE_DAYS });
}
