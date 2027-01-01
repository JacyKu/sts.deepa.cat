import { getPageEmbedText } from '../../lib/embed-text';
import CharmEvalPage from '../_src/components/charmEvalPage';

export const dynamic = 'force-dynamic';

const embedText = getPageEmbedText('charm-eval');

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

export default function CharmEval() {
    return <CharmEvalPage />;
}
