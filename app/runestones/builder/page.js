import { getPageEmbedText } from '../../../lib/embed-text';
import { getRunestoneAssetVersion } from '../../../lib/runestone-assets';
import DeckBuilder from '../../_src/components/deckBuilder';
import { fetchRunestoneCards } from '../../_src/utils/runestones';

export const dynamic = 'force-dynamic';

const embedText = getPageEmbedText('runestones-builder');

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

export default async function DeckBuilderPage() {
    const { cards, error } = await fetchRunestoneCards();
    return <DeckBuilder cards={cards} error={error} assetVersion={getRunestoneAssetVersion()} />;
}
