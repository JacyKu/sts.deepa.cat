import { NextResponse } from 'next/server';
import { attachRankHistoryToScores } from '../../../../lib/leaderboard-cache';

export const dynamic = 'force-dynamic';

const API_URL = 'https://api.playmonumenta.com';
const MAX_LIMIT = 100;

// The browser cannot call api.playmonumenta.com directly (the site's CSP only
// allows same-origin connections), so the leaderboard pages go through here.
export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const objective = (searchParams.get('objective') || '').trim();
    if (!objective) {
        return NextResponse.json({ error: 'objective is required' }, { status: 400 });
    }
    const page = Math.max(1, Number(searchParams.get('page')) || 1);
    const limit = Math.min(MAX_LIMIT, Math.max(1, Number(searchParams.get('limit')) || MAX_LIMIT));
    const url = `${API_URL}/leaderboards/${encodeURIComponent(objective)}?page=${page}&limit=${limit}`;
    try {
        const response = await fetch(url, {
            cache: 'no-store',
            signal: AbortSignal.timeout(12000),
        });
        const data = await response.json().catch(() => null);
        if (!response.ok) {
            return NextResponse.json(
                { error: (data && data.error) || 'Leaderboard request failed' },
                { status: response.status }
            );
        }
        const payload = data && typeof data === 'object' ? data : {};
        const enriched = attachRankHistoryToScores(
            objective,
            Array.isArray(payload.scores) ? payload.scores : []
        );
        return NextResponse.json({ ...payload, scores: enriched.scores, historyDay: enriched.historyDay });
    } catch (error) {
        return NextResponse.json({ error: 'Could not reach the Monumenta API.' }, { status: 502 });
    }
}
