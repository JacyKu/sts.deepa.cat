import { NextResponse } from 'next/server';
import { ensureLeaderboardCache } from '../../../../../lib/leaderboard-cache';

export const dynamic = 'force-dynamic';

// GET /api/v2/leaderboards/cache
// Current state of the player-leaderboard snapshot. The client polls this
// while the first refresh is still running.
export async function GET() {
    return NextResponse.json(ensureLeaderboardCache());
}

// POST /api/v2/leaderboards/cache
// Forces a fresh snapshot (the Retry button while a refresh has failed).
export async function POST() {
    return NextResponse.json(ensureLeaderboardCache({ force: true }));
}
