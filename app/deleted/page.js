import { getPageEmbedText } from '../../lib/embed-text';
import RecentlyDeletedPage from '../_src/components/recentlyDeletedPage';

export const dynamic = 'force-dynamic';

const embedText = getPageEmbedText('deleted');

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

export default function MyRecentlyDeletedPage() {
    return <RecentlyDeletedPage />;
}
