import LeaderboardsPlayersView from '../../_src/components/leaderboardsPlayersView';
import { ensureLeaderboardCache } from '../../../lib/leaderboard-cache';

export const dynamic = 'force-dynamic';

export const metadata = {
    title: 'Leaderboard players',
    description: 'Find a Monumenta player and every leaderboard they are on.',
    openGraph: {
        title: 'Leaderboard players',
        description: 'Find a Monumenta player and every leaderboard they are on.',
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        title: 'Leaderboard players',
        description: 'Find a Monumenta player and every leaderboard they are on.',
        images: ['/favicon/favicon.png'],
    },
};

export default async function LeaderboardsPlayers() {
    let status;
    try {
        status = ensureLeaderboardCache();
    } catch (error) {
        status = { ready: false, refreshing: false, error: String(error) };
    }
    return <LeaderboardsPlayersView initialStatus={status} />;
}
