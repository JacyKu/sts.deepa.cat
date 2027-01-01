import { getPageEmbedText } from '../../lib/embed-text';
import SettingsPage from '../_src/components/settingsPage';

export const dynamic = 'force-dynamic';

const embedText = getPageEmbedText('settings');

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

export default function Settings() {
    return <SettingsPage />;
}
