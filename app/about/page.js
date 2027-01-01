import { getPageEmbedText } from '../../lib/embed-text';
import AboutPage from '../_src/components/aboutPage';

const embedText = getPageEmbedText('about');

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

export default function Page() {
    return <AboutPage />;
}
