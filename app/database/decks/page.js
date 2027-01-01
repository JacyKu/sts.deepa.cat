import { getPageEmbedText } from '../../../lib/embed-text';
import DecksDatabase from '../../_src/components/decksDatabase';
import { getRunestoneAssetVersion } from '../../../lib/runestone-assets';
import { fetchRunestoneCards } from '../../_src/utils/runestones';

export const dynamic = 'force-dynamic';

const embedText = getPageEmbedText('database-decks');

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

export default async function DecksDatabasePage() {
    const { cards } = await fetchRunestoneCards();
    return <DecksDatabase cards={cards} assetVersion={getRunestoneAssetVersion()} />;
}
