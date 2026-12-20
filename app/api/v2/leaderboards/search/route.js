import { NextResponse } from 'next/server';
import {
    getLeaderboardCacheStatus,
    searchLeaderboardScores,
    attachRankHistoryToScores,
    normalizeMinecraftUuid,
    resolveMinecraftUuidToName,
} from '../../../../../lib/leaderboard-cache';
import { limitRequest } from '../../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

const API_URL = 'https://api.playmonumenta.com';
const PAGE_SIZE = 100;
const CONCURRENCY = 4;
// Search at most the top 4,000 rows when the cached snapshot is unavailable.
// The response tells the client when it was truncated.
const MAX_PAGES = 40;
const MAX_MATCHES = 100;
const MAX_NAME_LENGTH = 64;
const MAX_OBJECTIVE_LENGTH = 200;
const SEARCHES_PER_MINUTE = 20;

async function fetchPage(objective, page) {
    const response = await fetch(
        `${API_URL}/leaderboards/${encodeURIComponent(objective)}?page=${page}&limit=${PAGE_SIZE}`,
        { cache: 'no-store', signal: AbortSignal.timeout(15000) }
    );
    if (!response.ok) throw new Error(`Monumenta API responded ${response.status}`);
    return response.json();
}

// There is no server-side player filter in the Monumenta API. The cached
// snapshot answers almost every search; the live walk below is only a fallback
// for a board the snapshot has not indexed yet.
export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const objective = (searchParams.get('objective') || '').trim();
    const rawName = (searchParams.get('name') || '').trim();
    if (!objective || !rawName) {
        return NextResponse.json({ error: 'objective and name are required' }, { status: 400 });
    }
    if (objective.length > MAX_OBJECTIVE_LENGTH || rawName.length > MAX_NAME_LENGTH) {
        return NextResponse.json({ error: 'objective or name is too long' }, { status: 400 });
    }

    const limited = limitRequest({
        request,
        bucket: 'leaderboard-search',
        limit: SEARCHES_PER_MINUTE,
        windowMs: 60 * 1000,
        hint: 'Too many leaderboard searches, wait a minute.',
    });
    if (limited) return limited;

    const uuid = normalizeMinecraftUuid(rawName);
    let searchName = rawName;
    let resolvedName = null;
    if (uuid) {
        resolvedName = await resolveMinecraftUuidToName(uuid);
        if (!resolvedName) {
            return NextResponse.json({ error: 'uuid-not-found' }, { status: 404 });
        }
        searchName = resolvedName;
    }
    const exact = Boolean(uuid);

    const cacheStatus = getLeaderboardCacheStatus();
    if (cacheStatus.ready) {
        const cached = searchLeaderboardScores(objective, searchName, MAX_MATCHES, { exact });
        if (cached) {
            const enriched = attachRankHistoryToScores(objective, cached.matches);
            return NextResponse.json({
                objective,
                displayName: cached.board.displayName,
                total: cached.board.total,
                scanned: cached.board.total,
                truncated: cached.truncated,
                matches: enriched.scores,
                historyDay: enriched.historyDay,
                ...(resolvedName ? { resolvedName } : {}),
            });
        }
    }

    const name = searchName.toLowerCase();
    try {
        const first = await fetchPage(objective, 1);
        const total = Number(first.total) || 0;
        const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
        const pages = Math.min(MAX_PAGES, totalPages);
        const matches = [];
        let scanned = 0;
        let matchLimitReached = false;
        const collect = (data) => {
            const scores = Array.isArray(data.scores) ? data.scores : [];
            scanned += scores.length;
            for (const score of scores) {
                if (matches.length >= MAX_MATCHES) {
                    matchLimitReached = true;
                    break;
                }
                const scoreName = String(score.name || '').toLowerCase();
                if (exact ? scoreName === name : scoreName.includes(name)) {
                    matches.push(score);
                }
            }
        };
        collect(first);
        let nextPage = 2;
        async function worker() {
            while (nextPage <= pages && matches.length < MAX_MATCHES) {
                const page = nextPage++;
                collect(await fetchPage(objective, page));
            }
        }
        await Promise.all(Array.from({ length: CONCURRENCY }, worker));
        matches.sort((a, b) => a.rank - b.rank);
        const enriched = attachRankHistoryToScores(objective, matches);
        return NextResponse.json({
            objective,
            displayName: first.displayName,
            total,
            scanned,
            truncated: pages < totalPages || matchLimitReached,
            matches: enriched.scores,
            historyDay: enriched.historyDay,
            ...(resolvedName ? { resolvedName } : {}),
        });
    } catch (error) {
        return NextResponse.json({ error: 'Could not search this leaderboard.' }, { status: 502 });
    }
}
