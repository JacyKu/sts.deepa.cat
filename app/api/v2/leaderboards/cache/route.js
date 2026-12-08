import { NextResponse } from 'next/server';
import { ensureLeaderboardCache } from '../../../../../lib/leaderboard-cache';
import { requireModerator } from '../../../../../lib/moderation';
import { limitRequest } from '../../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

const REFRESHES_PER_MINUTE = 10;

// GET is polled by the player page, so it only reports the cache status.
export async function GET() {
    return NextResponse.json(ensureLeaderboardCache());
}

// POST backs the Retry button. A full forced rescan is reserved for
// moderators; other visitors can still kick off the normal stale refresh.
export async function POST(request) {
    const limited = limitRequest({
        request,
        bucket: 'leaderboard-cache-refresh',
        limit: REFRESHES_PER_MINUTE,
        windowMs: 60 * 1000,
        hint: 'Too many leaderboard refreshes, wait a minute.',
    });
    if (limited) return limited;

    const auth = await requireModerator();
    return NextResponse.json(ensureLeaderboardCache({ force: !auth.error }));
}
