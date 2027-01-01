import { getPageEmbedText } from '../../../lib/embed-text';
import AccountProfilePage from '../../_src/components/accountProfilePage';

export const dynamic = 'force-dynamic';

const embedText = getPageEmbedText('account-profile');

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

export default function MyProfilePage() {
    return <AccountProfilePage />;
}
