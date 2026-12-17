import { NextResponse } from 'next/server';
import {
    DECK_RESTORE_DAYS,
    listDeletedDecks,
    purgeExpiredDeletedDecks,
} from '../../../../../lib/sts-decks';
import { getDiscordUser } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET() {
    const user = await getDiscordUser();
    if (!user) {
        return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    }
    try {
        purgeExpiredDeletedDecks();
    } catch (error) {
        console.error('[sts-decks] could not purge deleted decks:', error.message);
    }
    const decks = listDeletedDecks(user.id).map((row) => ({
        id: row.id,
        name: row.name || null,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        deletedAt: row.deleted_at,
        restoreUntil: row.restore_until,
    }));
    return NextResponse.json({ decks, restoreDays: DECK_RESTORE_DAYS });
}
