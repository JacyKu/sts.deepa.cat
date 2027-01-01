import { getPageEmbedText } from '../../lib/embed-text';
import PollsPage from '../_src/components/pollsPage';

const embedText = getPageEmbedText('polls');

export const metadata = {
    title: embedText.title,
    description: embedText.description,
    keywords: 'Monumenta, Minecraft, MMORPG, Class updates, Polls, Voting',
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

export default function Page() {
    return <PollsPage />;
}
