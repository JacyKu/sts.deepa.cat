import { NextResponse } from 'next/server';
import {
    ensureLeaderboardCache,
    findPlayerLeaderboards,
} from '../../../../../lib/leaderboard-cache';

export const dynamic = 'force-dynamic';

// GET /api/v2/leaderboards/player?name=...
// Answers from the cached snapshot of every leaderboard. While the first
// snapshot is still being built it returns { ready: false } so the client can
// show a preparing state and try again.
export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const name = (searchParams.get('name') || '').trim();
    if (!name) {
        return NextResponse.json({ error: 'name is required' }, { status: 400 });
    }

    const status = ensureLeaderboardCache();
    if (!status.ready) {
        return NextResponse.json({
            ready: false,
            refreshing: status.refreshing,
            lastCompletedAt: status.lastCompletedAt,
            error: status.error,
            boards: [],
        });
    }

    return NextResponse.json({
        ready: true,
        name,
        boards: findPlayerLeaderboards(name),
        lastCompletedAt: status.lastCompletedAt,
    });
}
