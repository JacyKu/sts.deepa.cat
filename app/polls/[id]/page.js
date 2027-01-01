import { getPageEmbedText } from '../../../lib/embed-text';
import PollPage from '../../_src/components/pollPage';

export const dynamic = 'force-dynamic';

const embedText = getPageEmbedText('poll');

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

export default async function Page({ params }) {
    const { id } = await params;
    return <PollPage pollId={id} />;
}
