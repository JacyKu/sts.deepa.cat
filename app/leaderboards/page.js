import LeaderboardsView from '../_src/components/leaderboardsView';
import { getLeaderboardCacheStatus } from '../../lib/leaderboard-cache';

export const dynamic = 'force-dynamic';

export const metadata = {
    title: 'Leaderboards',
    description: 'Browse Monumenta leaderboards and search for players',
    openGraph: {
        title: 'Leaderboards',
        description: 'Browse Monumenta leaderboards and search for players',
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        title: 'Leaderboards',
        description: 'Browse Monumenta leaderboards and search for players',
        images: ['/favicon/favicon.png'],
    },
};

const LEADERBOARDS_URL = 'https://api.playmonumenta.com/leaderboards';

async function getLeaderboards() {
    try {
        const response = await fetch(LEADERBOARDS_URL, {
            cache: 'no-store',
            signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) return { boards: [], failed: true };
        const boards = await response.json();
        if (!Array.isArray(boards)) return { boards: [], failed: true };
        return { boards, failed: false };
    } catch (error) {
        return { boards: [], failed: true };
    }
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
