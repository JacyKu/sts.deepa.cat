import { getPageEmbedText } from '../../../lib/embed-text';
import CustomItemsFavouritesPage from '../../_src/components/customItems/customItemsFavouritesPage';

export const dynamic = 'force-dynamic';

const embedText = getPageEmbedText('custom-items-favourites');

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
    return <CustomItemsFavouritesPage />;
}
