import { getPageEmbedText } from '../../../lib/embed-text';
import CustomItemsDatabasePage from '../../_src/components/customItems/customItemsDatabase';

export const dynamic = 'force-dynamic';

const embedText = getPageEmbedText('database-custom-items');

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

export default async function CustomItemsDatabase() {
    return <CustomItemsDatabasePage />;
}
