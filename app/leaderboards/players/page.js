import { getPageEmbedText } from '../../../lib/embed-text';
import LeaderboardsPlayersView from '../../_src/components/leaderboardsPlayersView';
import { ensureLeaderboardCache } from '../../../lib/leaderboard-cache';

export const dynamic = 'force-dynamic';

const embedText = getPageEmbedText('leaderboards-players');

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

export default async function LeaderboardsPlayers() {
    let status;
    try {
        status = ensureLeaderboardCache();
    } catch (error) {
        status = { ready: false, refreshing: false, error: String(error) };
    }
    return <LeaderboardsPlayersView initialStatus={status} />;
}
