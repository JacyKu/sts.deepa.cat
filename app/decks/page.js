import { getPageEmbedText } from '../../lib/embed-text';
import DecksPage from '../_src/components/decksPage';
import { getRunestoneAssetVersion } from '../../lib/runestone-assets';
import { fetchRunestoneCards } from '../_src/utils/runestones';

export const dynamic = 'force-dynamic';

const embedText = getPageEmbedText('decks');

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

export default async function MyDecksPage() {
    const { cards } = await fetchRunestoneCards();
    return <DecksPage cards={cards} assetVersion={getRunestoneAssetVersion()} />;
}
