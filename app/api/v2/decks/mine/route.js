import { NextResponse } from 'next/server';
import { listDecksByUser } from '../../../../../lib/sts-decks';
import { getDiscordUser } from '../../../../../lib/session';

export async function GET() {
    const user = await getDiscordUser();
    if (!user) {
        return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
    }
    const decks = listDecksByUser(user.id).map((row) => {
        const revision = row.revision || 1;
        const cardCount = Object.values(row.parsedState.deck || {}).reduce(
            (sum, copies) => sum + (Number(copies) || 0),
            0
        );
        return {
            id: row.id,
            name: row.name || null,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
            revision,
            state: row.parsedState,
            cardCount,
            savedToAccount: true,
            url: `/runestones/builder/${row.id}?v=${revision}`,
        };
    });
    return NextResponse.json({ decks });
}
