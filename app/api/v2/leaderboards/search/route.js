import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const API_URL = 'https://api.playmonumenta.com';
const PAGE_SIZE = 100;
const CONCURRENCY = 8;
// The largest board has ~35k players. Search the top 30k so a player-name
// lookup stays bounded; the response tells the client when it was truncated.
const MAX_PAGES = 300;

async function fetchPage(objective, page) {
    const response = await fetch(
        `${API_URL}/leaderboards/${encodeURIComponent(objective)}?page=${page}&limit=${PAGE_SIZE}`,
        { cache: 'no-store', signal: AbortSignal.timeout(15000) }
    );
    if (!response.ok) throw new Error(`Monumenta API responded ${response.status}`);
    return response.json();
}

// There is no server-side player filter in the Monumenta API, so this walks
// the board's pages and returns the rows whose name contains the query.
export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const objective = (searchParams.get('objective') || '').trim();
    const name = (searchParams.get('name') || '').trim().toLowerCase();
    if (!objective || !name) {
        return NextResponse.json({ error: 'objective and name are required' }, { status: 400 });
    }
    try {
        const first = await fetchPage(objective, 1);
        const total = Number(first.total) || 0;
        const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
        const pages = Math.min(MAX_PAGES, totalPages);
        const matches = [];
        let scanned = 0;
        const collect = (data) => {
            const scores = Array.isArray(data.scores) ? data.scores : [];
            scanned += scores.length;
            for (const score of scores) {
                if (
                    String(score.name || '')
                        .toLowerCase()
                        .includes(name)
                ) {
                    matches.push(score);
                }
            }
        };
        collect(first);
        let nextPage = 2;
        async function worker() {
            while (nextPage <= pages) {
                const page = nextPage++;
                collect(await fetchPage(objective, page));
            }
        }
        await Promise.all(Array.from({ length: CONCURRENCY }, worker));
        matches.sort((a, b) => a.rank - b.rank);
        return NextResponse.json({
            objective,
            displayName: first.displayName,
            total,
            scanned,
            truncated: pages < totalPages,
            matches,
        });
    } catch (error) {
        return NextResponse.json({ error: 'Could not search this leaderboard.' }, { status: 502 });
    }
}
