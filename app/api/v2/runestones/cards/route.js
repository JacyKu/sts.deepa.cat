import { NextResponse } from 'next/server';
import { fetchRunestoneCards } from '../../../../_src/utils/runestones';

export const dynamic = 'force-dynamic';

export async function GET() {
    const { cards, error } = await fetchRunestoneCards();
    if (error) {
        return NextResponse.json(
            { error: 'Could not load Runestone cards.' },
            { status: 502, headers: { 'Cache-Control': 'no-store' } }
        );
    }
    // The card list embeds moderator-managed alt art; don't let CDNs/bots hold
    // a stale copy after an upload or delete. The server-side cache above is
    // versioned by the Runestone asset version instead.
    return NextResponse.json({ cards }, { headers: { 'Cache-Control': 'no-store' } });
}
