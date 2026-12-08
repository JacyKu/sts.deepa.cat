import LeaderboardsView from '../_src/components/leaderboardsView';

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
    return <LeaderboardsView boards={boards} loadFailed={failed} initialBoard={initialBoard} />;
}
