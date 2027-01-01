import { getPageEmbedText } from '../../lib/embed-text';
import LeaderboardsView from '../_src/components/leaderboardsView';
import { getLeaderboardCacheStatus } from '../../lib/leaderboard-cache';

export const dynamic = 'force-dynamic';

const embedText = getPageEmbedText('leaderboards');

export const metadata = {
    title: embedText.title,
    description: embedText.description,
    openGraph: {
        title: embedText.title,
        description: embedText.description,
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        card: 'summary',
        title: embedText.title,
        description: embedText.description,
        images: ['/favicon/favicon.png'],
    },
};

const LEADERBOARDS_URL = 'https://api.playmonumenta.com/leaderboards';
// The list of boards changes rarely; keep it warm instead of hitting the API
// on every dynamic page render. Stale data is still better than an error page.
const BOARDS_CACHE_TTL_MS = 5 * 60 * 1000;
let boardsCache = null;
let boardsCacheAt = 0;
let boardsRequest = null;

async function fetchLeaderboards() {
    try {
        const response = await fetch(LEADERBOARDS_URL, {
            cache: 'no-store',
            signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) return null;
        const boards = await response.json();
        return Array.isArray(boards) ? boards : null;
    } catch (error) {
        return null;
    }
}

async function getLeaderboards() {
    if (boardsCache && Date.now() - boardsCacheAt < BOARDS_CACHE_TTL_MS) {
        return { boards: boardsCache, failed: false };
    }
    if (!boardsRequest) {
        boardsRequest = fetchLeaderboards().finally(() => {
            boardsRequest = null;
        });
    }
    const boards = await boardsRequest;
    if (boards) {
        boardsCache = boards;
        boardsCacheAt = Date.now();
        return { boards, failed: false };
    }
    if (boardsCache) return { boards: boardsCache, failed: false };
    return { boards: [], failed: true };
}

export default async function Leaderboards({ searchParams }) {
    const { boards, failed } = await getLeaderboards();
    // Deep links from the player search open a board directly.
    const params = await searchParams;
    const initialBoard = typeof params?.board === 'string' ? params.board : null;

    // The cache status is cheap to read and tells us how many distinct player
    // names the last completed scan found across every board.
    let uniquePlayers = null;
    try {
        const cache = getLeaderboardCacheStatus();
        if (cache.ready && cache.players > 0) uniquePlayers = cache.players;
    } catch {
        // A missing or unreadable cache should not take the page down.
    }

    return (
        <LeaderboardsView
            boards={boards}
            loadFailed={failed}
            initialBoard={initialBoard}
            uniquePlayers={uniquePlayers}
        />
    );
}
