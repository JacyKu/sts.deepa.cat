import { NextResponse } from 'next/server';
import {
    ensureLeaderboardCache,
    findPlayerLeaderboards,
    attachRankHistoryToPlayerBoards,
    normalizeMinecraftUuid,
    resolveMinecraftUuidToName,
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

    const uuid = normalizeMinecraftUuid(name);
    let queryName = name;
    let resolvedName = null;
    if (uuid) {
        resolvedName = await resolveMinecraftUuidToName(uuid);
        if (!resolvedName) {
            return NextResponse.json({ error: 'uuid-not-found' }, { status: 404 });
        }
        queryName = resolvedName;
    }

    const enriched = attachRankHistoryToPlayerBoards(findPlayerLeaderboards(queryName), queryName);
    return NextResponse.json({
        ready: true,
        name: queryName,
        boards: enriched.boards,
        historyDay: enriched.historyDay,
        lastCompletedAt: status.lastCompletedAt,
        ...(resolvedName ? { resolvedName, resolvedFromUuid: true } : {}),
    });
}
